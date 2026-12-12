import express from "express";
import https from "https";
import { randomBytes } from "crypto";
import path from "path";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
import { encryptSecret, decryptSecret } from "./server/crypto";
import {
  createSessionToken,
  verifySessionToken,
  passwordMatches,
  passwordMatchesTolerante,
  hashPassword,
  isBcryptHash,
  isSaasAdmin,
  readCookie,
  serializeSessionCookie,
  SESSION_MAX_AGE_SECONDS,
  type SessionPayload
} from "./server/auth";
import { idCompaniaPlataforma, establecerIdCompaniaPlataforma, idPlataformaDesdeParametros, esCompaniaPlataforma, CLAVE_ID_COMPANIA_PLATAFORMA, MENSAJE_PLATAFORMA_SIN_COMPROBANTES } from "./server/companiaPlataforma";
import { crearCacheUsuarios, decidirAccesoContador, sesionDesdeUsuario, type UsuarioVigente } from "./server/accesoContador";
import { modulosEfectivos, requiereFiltroModulos, decidirAccesoModulo, type UsuarioVigenteConModulos } from "./server/permisosModulos";
import { registrarRutasRoles, cargarModulosDeUsuario, resolverRolDeUsuario, interpretarIdRol, decidirRolUsuario } from "./server/rolesRutas";
import { decidirUltimoAdministrador, bloquearAdministradoresActivos, otrosAdministradores } from "./server/ultimoAdministrador";
import type { ModuloId } from "./src/utils/rolesModulos";
import { rutaPermitidaConCambioPendiente } from "./server/cambioObligatorio";
import { decidirCambioEstado, type DecisionCambioEstado } from "./server/estadoUsuario";
import { politicaDesdeParametros, validarNuevaContrasena, crearLimiteIntentos, generarContrasenaTemporal } from "./server/contrasena";
import { obtenerCertificadoHttps } from "./server/httpsCert";
import { verificarLlaveP12, firmarXadesEpes, type PoliticaFirma } from "./server/haciendaSigner";
import {
  calcularLineas,
  calcularResumen,
  redondear as redondearHacienda,
  limpiarIdentificacion,
  codigoActividadValido,
  generarConsecutivo,
  generarClaveNumerica,
  fechaEmisionCR,
  construirXmlComprobante,
  errorSucursalTerminal,
  desglosarClaveOConsecutivo,
  validarMediosPago,
  cuadrarMediosPago,
  recortarDetalle,
  esMercanciaPorCabys,
  receptorDesdeXml,
  RAZON_MAX,
  type EmisorFactura,
  type ReceptorFactura,
  type LineaFacturaInput,
  type MedioPagoComprobante,
  type ResumenCalculado
} from "./server/haciendaFactura";
import { obtenerTokenHaciendaConVigencia, enviarFacturaHacienda, consultarEstadoHacienda, esperarResolucionHacienda, resolverEndpointsHacienda, listarComprobantesEmitidos, formatoEmisorHacienda, crearCacheTokensHacienda, claveCacheToken } from "./server/haciendaApi";
import type { AmbienteHacienda, EstadoHaciendaResultado, EndpointsHacienda, ParametrosSondeo } from "./server/haciendaApi";
import { identificacionReceptorValida, decidirTipoComprobante, tipoDocReferencia, codigoEnCatalogo, codigosDe, CATALOGOS_SIN_BD, problemasEmisor, problemasTransmision, errorDetalle, validarTercero, errorLongitudReceptor, LARGOS_RECEPTOR, exigeActividadReceptor, normalizarCodigoActividadReceptor, errorUnidadMedida, resolverUnidadProveedor, leerUnidadesServicio, UNIDADES_SERVICIO_SIN_BD, type EntradaCatalogo, type TipoCatalogo } from "./server/haciendaReglas";
import { crearCacheCabys, verificarCabysConCache, type ResultadoCabys } from "./server/cabysVerificacion";
import { calcularProximoIntento, decidirAccionCola, clasificarRespuestaEnvio, estadoTrasConsultaCola, estadoSinRespuesta, bloqueoMinimoSeg, correoReclamable, type ParametrosCola } from "./server/haciendaCola";
import { cabys as buscarCabysHacienda, contribuyente as consultarContribuyente, tipoCambio as consultarTipoCambio, exoneracion as consultarExoneracion, HaciendaPublicaError, type TipoCambio } from "./server/haciendaPublica";
import { fechaCR, fechaHoraCR, sumarDiasCR } from "./src/utils/fechaCR";
import { errorIdentificacion, esTipoIdentificacion, soloDigitosIdentificacion, normalizarIdentificacion, identificacionParaGuardar } from "./src/utils/identificacion";
import { terminoPersona } from "./src/utils/terminoPersona";
import { normalizarCodigoActividad } from "./src/utils/codigoActividad";
import { errorDatosFiscalesAlta } from "./src/utils/datosFiscales";
import { ivaEfectivo, precioConIva } from "./src/utils/precios";
import { normalizarWhatsapp, normalizarMensajeWhatsapp, WhatsappInvalidoError } from "./src/utils/whatsapp";
import { normalizarModalidad, servicioCompatible } from "./src/utils/modalidad";
import { esReservasEnLinea, normalizarReservasEnLinea, aceptaReservaEnLinea } from "./src/utils/reservasEnLinea";
import { serviciosDefectoParaPerfil } from "./server/serviciosDefecto";
import { parsearEspecialidades, hayVariasEspecialidades, normalizarEspecialidad } from "./src/utils/especialidades";
import { calcularResumenCaso, contarConsultasPorFacturar, type CalculoHonorarios, type ComprobanteCaso, type CuentaCobrarCaso } from "./server/resumenCaso";
import { parsearFacturaProveedorXML } from "./server/xmlProveedorParser";
import { parsearDetalleComprobante } from "./server/xmlDetalleComprobante";
import type { CondicionImpuesto, DetalleComprobante, FacturaCorreoResumen } from "./src/utils/comprobanteRecibido";
import type { CompaniaSmtpConfig } from "./src/data/mockData";
import { sendMail, createTransportFromConfig } from "./server/mailer";
import type { AdjuntoEmail } from "./server/mailer";
import { adjuntoIcsParaPaciente, eventoDesdeCita, generarCalendarioIcs } from "./server/ics";
import { generarPdfDesdeHtml } from "./server/pdf";
import { bloquearArchivosInternos, cabecerasSeguridad, mensajeErrorPublico } from "./server/seguridadHttp";
import { renderFacturaPdf, renderConsultaPacientePdf } from "./server/pdfTemplates";
import { renderCitaEmail, renderCitaEmailProfesional, renderConsultaEmail, renderFacturaEmail, renderAccountStatusEmail, renderAvisoSuspensionMoraEmail, renderNuevaEmpresaEmail, renderPasswordResetEmail, renderSolicitudDesbloqueoEmail, renderRecordatorioDocumentosEmail, renderSmtpTestEmail } from "./server/emailTemplates";
import { crearServicioErp, registrarRutasErp } from "./server/erpServicio";
import { registrarRutasFidelidad, registrarSellosPorFactura, revertirSellosPorFactura, verificarCitaSinCanje, revertirCanjePorCita, ErrorFidelidad } from "./server/fidelidadRutas";
import { cambiaronDatosSuscriptor } from "./server/erpIntegracion";
import { calcularTiempoTrasladoMinutos, TrasladoNoCalculableError, TrasladoServicioNoDisponibleError, MENSAJE_TRASLADO_NO_DISPONIBLE } from "./server/googleMaps";
import { tocaRecordatorio } from "./server/recordatoriosCasos";
import { slotLibre, haySolapeConCitas, haySolapeConBloqueos, haySolapeCitaPaciente, minutosDesdeMedianoche, validarTransicionEstado, esFechaHoraValida, fechaHoraEsPasada, esEstadoActivo, ESTADOS_CITA, validarDatosDomicilio, validarEspecialidadCita, esFechaValida, esCorreoValido, esTelefonoValido, esFechaNacimientoValida, errorVentanaReserva, evaluarAutogestionCita, validarMotivoCancelacion, esTokenGestionValido, accionHistorialDeCambio, type DatosDomicilio, type EvaluacionAutogestion } from "./server/citasReglas";
import { generarTokenGestion, hashTokenGestion, enlaceGestionRelativo, enlaceGestionAbsoluto } from "./server/tokenGestion";
import { configReservaDe, errorConfigReserva, valorConfigReserva, type ConfigReserva } from "./src/utils/reservaConfig";
import { validarParametrosRenta } from "./server/impuestoRenta";
import { construirReporteD104, construirReporteD101 } from "./server/reportesFiscales";
import { avisoComprobantesDescartados, filasCompraDesdeDetalle,filtrarFilasCompra, filasVentaDesde, filtrarFilasVenta, resumenPorTarifa, totalesReporte, validarFiltrosCompras, validarFiltrosVentas, hojasExcelCompras, hojasExcelVentas, normalizarTexto, soloDigitosDeBusqueda, type FacturaVentaDato } from "./server/reportesIva";
import { generarXlsx } from "./server/xlsx";
import { RUTAS_REPORTE_IVA, type ReporteIvaCompras, type ReporteIvaVentas, type GastoSinXml } from "./src/utils/reportesIva";
import { calcularBienesCapital, validarClasificacionBienCapital } from "./server/depreciacion";
import type { ParametrosRenta } from "./server/impuestoRenta";
import { recolectarComprobantes, verificarConexionImap, listarCarpetas, carpetasDe, MAX_XML_BYTES } from "./server/correoProveedores";
import { analizarClaveComprobante, claveEsDelProveedor, mismaIdentificacion, normalizarMontoAbono, aplicarNotaCredito, validarFechaNoFutura, fechaYmd, esFechaYmdReal, mensajePeriodoCerrado, creditoFiscalNeto, comprasDeduciblesNetas } from "./server/cxpReglas";
import { saldoFavorPorAnulacion, aplicarCreditoACuenta, estadoSaldoFavor, puedeRevertirSaldoFavor, montoAplicacionSaldoFavor, montoDevolucionSaldoFavor, errorFechaMovimiento } from "./server/cxcReglas";
import { fijarUsuarioAuditoria, llamarProcedimiento, primeraFila, errorDeProcedimiento, cuerpoDeError, mensajeDePeriodoCerrado, mensajeProcedimientosFaltantes, leerVersionEsperada, consultarEstadoProcedimientos } from "./server/procedimientos";
import type { EstadoProcedimientos } from "./server/procedimientos";
import type { ConfigImap, AvanceCarpeta } from "./server/correoProveedores";
import type { CategoriaActivo, Company, Patient, Cita, Consultation, CalendarBlock, CompanyPayment, HorarioAtencion, HorarioDomicilio, DiaSemana, Servicio, Factura, CuentaCobrar, PagoCuentaCobrar, SaldoFavorCliente, MovimientoSaldoFavor, Proveedor, CuentaPagar, PagoCuentaPagar, NotaCreditoProveedor, ReporteD104, ReporteD101, GastosManualesAnuales, PorcentajeDieta, PlantillaDieta, CasoLegal, ModalidadHonorarios, DocumentoCaso, ActuacionCaso, NotificationLog, CompaniaImapConfig } from "./src/data/mockData";
import { DEFAULT_HORARIO_ATENCION } from "./src/data/mockData";
import { createServer as createViteServer } from "vite";
import {
  defaultCompanies,
  defaultUsers,
  defaultPatients,
  defaultConsultations,
  defaultCitas,
  defaultSmtpConfigs,
  defaultNotificationLogs,
  defaultCalendarBlocks,
  defaultCompanyPayments,
  defaultServicios,
  defaultFacturas,
  defaultPorcentajesDieta,
  defaultPlantillasDieta,
  defaultModalidadesHonorarios
} from "./src/data/mockData";
import { COSTA_RICA_PROVINCIAS } from "./src/data/costaRicaLocations";

dotenv.config();

// --- MySQL Setup & In-Memory Fallbacks ---
let pool: mysql.Pool | null = null;
let dbConnected = false;
let dbError: string | null = null;

// Dual-mode Storage Fallback variables if MySQL is offline
let localCompanies = [...defaultCompanies];
let localUsers = [...defaultUsers];
let localPatients = [...defaultPatients];
let localConsultations = [...defaultConsultations];
let localCitas = [...defaultCitas];
let localSmtpConfigs = [...defaultSmtpConfigs];
let localLogs = [...defaultNotificationLogs];
let localCalendarBlocks = [...defaultCalendarBlocks];
let localPorcentajesDieta: PorcentajeDieta[] = [...defaultPorcentajesDieta];
let localPlantillasDieta: PlantillaDieta[] = [...defaultPlantillasDieta];
let localCompanyPayments: CompanyPayment[] = [...defaultCompanyPayments];
let localServicios: Servicio[] = [...defaultServicios];
let localFacturas: Factura[] = [...defaultFacturas];
let localCuentasCobrar: Omit<CuentaCobrar, "pagos">[] = [];
let localCxcPagos: PagoCuentaCobrar[] = [];
let localSaldosFavor: Array<Omit<SaldoFavorCliente, "movimientos">> = [];
let localSaldosFavorMov: MovimientoSaldoFavor[] = [];
let localProveedores: Proveedor[] = [];
let localCuentasPagar: Omit<CuentaPagar, "pagos">[] = [];
let localCxpPagos: PagoCuentaPagar[] = [];
let localCxpNotasCredito: NotaCreditoProveedor[] = [];
// Categorías de activos depreciables del modo sin BD (con BD: tabla activos_categorias, docs/sql/2026-12-03-d101-bienes-capital.sql).
// Las mismas tasas de la migración; solo para demostración en memoria.
let localActivosCategorias: CategoriaActivo[] = [
  { id: 1, nombre: "Equipo médico y de laboratorio", tasaDepreciacionAnual: 10, activo: true, orden: 10 },
  { id: 2, nombre: "Mobiliario y equipo de oficina", tasaDepreciacionAnual: 10, activo: true, orden: 20 },
  { id: 3, nombre: "Equipo de cómputo", tasaDepreciacionAnual: 10, activo: true, orden: 30 },
  { id: 4, nombre: "Vehículos", tasaDepreciacionAnual: 10, activo: true, orden: 40 },
  { id: 5, nombre: "Edificios y mejoras", tasaDepreciacionAnual: 2, activo: true, orden: 50 }
];
interface LocalGastosManuales extends GastosManualesAnuales { idCompania: number; anio: number; }
let localGastosManuales: LocalGastosManuales[] = [];
interface LocalCierreFiscal { id: number; idCompania: number; tipo: "D104" | "D101"; periodo: string; datos: ReporteD104 | ReporteD101; creadoPor: string | null; creadoEn: string; }
let localCierresFiscales: LocalCierreFiscal[] = [];
let localParametrosRenta: ParametrosRenta[] = [];
let localCasos: Omit<CasoLegal, "documentos" | "actuaciones" | "resumen">[] = [];
let localDocumentosCaso: DocumentoCaso[] = [];
let localActuacionesCaso: ActuacionCaso[] = [];

interface LocalHaciendaConfig {
  idCompania: number;
  ambiente: 'SANDBOX' | 'PRODUCCION' | 'PRUEBAS_LOCAL';
  usuarioAtv: string;
  passwordAtvCifrado: string;
  certificadoP12Cifrado: string;
  certificadoPinCifrado: string;
  certificadoNombreArchivo: string | null;
  certificadoVenceEn: string | null;
  ultimoConsecutivo: number;
  ultimoConsecutivoNc: number;
  ultimoConsecutivoNd: number;
  ultimoConsecutivoTe: number;
  // Sucursal (3 dígitos) y terminal (5) del consecutivo, y numeración mínima por tipo de documento.
  sucursal: string;
  terminal: string;
  numeracionMinimaFe: number;
  numeracionMinimaNc: number;
  numeracionMinimaNd: number;
  numeracionMinimaTe: number;
  correoAutomatico: boolean;
  configVerificada: boolean;
  configVerificadaEn: string | null;
}
let localHaciendaConfigs: LocalHaciendaConfig[] = [];
// Terceros a los que se factura por paciente (modo sin BD).
interface LocalReceptorFactura { id: number; idCompania: number; idPaciente: number; tipoIdentificacion: string; numero: string; nombre: string; correo: string | null; telefono: string | null; codigoActividad: string | null; creadoEn: string; }
let localReceptoresFactura: LocalReceptorFactura[] = [];

type CredencialesAtv = { ambiente: AmbienteHacienda; usuarioAtv: string; passwordAtv: string };
type CertificadoEmpresa = { p12Base64: string; pin: string };

/** Montos con 5 decimales, la precisión de los comprobantes de Hacienda. */
function redondearMonto(n: number): number {
  return Math.round(n * 100000) / 100000;
}

// --- Procedimientos almacenados financieros (db/procedimientos, npm run db:procedimientos) ---
// Las operaciones financieras con BD (pagos, anulaciones, saldo a favor...) corren en procedimientos
// de MySQL. Se compara la versión instalada (esquema_procedimientos) con db/procedimientos/version.json:
// al arrancar y, mientras no coincidan, cada 10 s como máximo cuando una ruta los necesita.
let estadoProcedimientos: EstadoProcedimientos = { esperada: leerVersionEsperada(), instalada: null, ok: false };
let ultimaVerificacionProcedimientos = 0;
/** Usuario de auditoría de las operaciones que no hace una persona (efectos de Notas al recibirlas Hacienda, cola). */
const USUARIO_SISTEMA = "sistema";

async function verificarProcedimientos(forzar = false): Promise<EstadoProcedimientos> {
  if (!dbConnected || !pool) return estadoProcedimientos;
  if (!forzar && (estadoProcedimientos.ok || Date.now() - ultimaVerificacionProcedimientos < 10_000)) return estadoProcedimientos;
  ultimaVerificacionProcedimientos = Date.now();
  estadoProcedimientos = await consultarEstadoProcedimientos(pool, estadoProcedimientos.esperada ?? leerVersionEsperada());
  return estadoProcedimientos;
}

/** Responde 503 y devuelve false si los procedimientos no están instalados en la versión esperada. */
async function exigirProcedimientos(res: express.Response): Promise<boolean> {
  const estado = await verificarProcedimientos();
  if (estado.ok) return true;
  res.status(503).json({ error: mensajeProcedimientosFaltantes(estado.esperada) });
  return false;
}

/** Responde el error de un procedimiento (o cualquier error de la operación) con el status que le corresponde. */
function responderErrorProcedimiento(res: express.Response, err: any, sustituciones: Record<string, string | ((args: string[]) => string)> = {}): void {
  const e = errorDeProcedimiento(err, sustituciones, estadoProcedimientos.esperada);
  res.status(e.status).json(cuerpoDeError(e));
}


async function setupDatabase() {
  const host = process.env.DB_HOST;
  const port = parseInt(process.env.DB_PORT || "");
  const user = process.env.DB_USER;
  const password = process.env.DB_PASSWORD || "";
  const database = process.env.DB_NAME;

  try {
    console.log(`[MySQL] Conectando al servidor en ${host}:${port} como usuario ${user}...`);
    
    // Create connection to create database if not exists
    const initConn = await mysql.createConnection({
      host,
      port,
      user,
      password,
      connectTimeout: 5000
    });

    console.log(`[MySQL] Creando la base de datos '${database}' si no existe...`);
    await initConn.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);

    // El servidor tenía max_allowed_packet en el default de MySQL (1MB) — muy poco para un
    // UPDATE con el logo de empresa como data URL base64 (ver CompanySettings.tsx), que fallaba
    // en silencio. SET GLOBAL no sobrevive un reinicio de MySQL (no tenemos acceso al my.cnf del
    // servidor remoto) y — importante — tampoco actualiza el valor de sesión de conexiones que
    // ya estaban abiertas al momento de ejecutarlo. Por eso se aplica aquí, en initConn, ANTES de
    // crear el pool: así toda conexión del pool nace después del cambio y lo hereda de una vez,
    // sin arriesgarse a que quede una conexión reciclada anclada al límite viejo de 1MB.
    try {
      await initConn.query(`SET GLOBAL max_allowed_packet = 16777216`);
    } catch (err: any) {
      console.warn(`[MySQL] No se pudo elevar max_allowed_packet (¿faltan privilegios?): ${err.message}`);
    }

    await initConn.end();

    // Reconnect to the database itself with multipleStatements enabled
    pool = mysql.createPool({
      host,
      port,
      user,
      password,
      database,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      connectTimeout: 5000,
      multipleStatements: true,
      // Sin esto, mysql2 devuelve las columnas DECIMAL como string (p.ej. "1200.00") — rompe
      // cualquier .toLocaleString()/aritmética directa en el frontend sobre montos de
      // facturas/CXC/CXP. Los montos de esta app caben muy por debajo de Number.MAX_SAFE_INTEGER,
      // así que no hay riesgo real de pérdida de precisión de punto flotante.
      decimalNumbers: true
    });

    console.log(`[MySQL] Conexión establecida con éxito a '${database}'.`);

    console.log(`[MySQL] Verificando y poblando catálogo de ubicaciones (provincia/cantón/distrito) si está vacío...`);
    await seedUbicaciones();

    console.log(`[MySQL] Verificando y poblando datos de prueba si están vacíos...`);
    await seedDefaultData();

    dbConnected = true;
    dbError = null;
    const procedimientos = await verificarProcedimientos(true);
    if (!procedimientos.ok) {
      console.warn(`⚠️ [MySQL] Procedimientos almacenados: versión instalada ${procedimientos.instalada ?? "(ninguna)"}, esperada ${procedimientos.esperada ?? "(desconocida)"}. Las operaciones financieras responderán 503 hasta ejecutar npm run db:procedimientos.`);
    }
    console.log("[MySQL] ¡Todo el tratamiento de la base de datos MySQL se configuró con éxito!");
  } catch (err: any) {
    dbConnected = false;
    dbError = err.message || String(err);
    console.error("⚠️ [MySQL] No se pudo conectar a la base de datos externa:", dbError);
    console.log("[MySQL] La aplicación continuará ejecutándose utilizando almacenamiento simulado en memoria/Local.");
  }
}

// El esquema (CREATE TABLE / ALTER TABLE ... ADD COLUMN IF NOT EXISTS) que antes vivía en
// createTables() ya se aplicó por completo a la base de datos de producción (verificado
// 2026-08-05) y se retiró del proyecto a pedido explícito — la definición completa sigue
// disponible en el historial de git de este archivo si algún día hace falta reconstruir el
// esquema desde cero (backup restaurado, entorno nuevo, etc.).

// Siembra provincias/cantones/distritos desde COSTA_RICA_PROVINCIAS (fuente ya cotejada contra
// Registro Nacional/IGN/SNITCR, INEC y el catálogo v4.4 de Hacienda — ver comentario al inicio de
// src/data/costaRicaLocations.ts) si la tabla está vacía. id de cantón = provincia+código propio
// (p.ej. "101"), id de distrito = cantón+código propio (p.ej. "10101") — mismo esquema que
// POS-RESTAURANTE, y coincide con la convención de cantonId/distritoId que Patient ya usaba.
async function seedUbicaciones() {
  if (!pool) return;

  const [provRows] = await pool.query("SELECT COUNT(*) as count FROM cr_provincias");
  if ((provRows as any)[0].count > 0) return;

  console.log("[MySQL] Sembrando catálogo de provincias/cantones/distritos...");
  for (const provincia of COSTA_RICA_PROVINCIAS) {
    await pool.query("INSERT INTO cr_provincias (codigo, nombre) VALUES (?, ?)", [provincia.codigo, provincia.nombre]);
    for (const canton of provincia.cantones) {
      const cantonId = `${provincia.codigo}${canton.codigo}`;
      await pool.query(
        "INSERT INTO cr_cantones (id, provinciaCodigo, codigo, nombre) VALUES (?, ?, ?, ?)",
        [cantonId, provincia.codigo, canton.codigo, canton.nombre]
      );
      for (const distrito of canton.distritos) {
        const distritoId = `${cantonId}${distrito.codigo}`;
        await pool.query(
          "INSERT INTO cr_distritos (id, cantonId, codigo, nombre) VALUES (?, ?, ?, ?)",
          [distritoId, cantonId, distrito.codigo, distrito.nombre]
        );
      }
    }
  }
  console.log("[MySQL] Catálogo de ubicaciones sembrado con éxito.");
}

async function seedDefaultData() {
  if (!pool) return;

  const [companiesRows] = await pool.query("SELECT COUNT(*) as count FROM companias");
  if ((companiesRows as any)[0].count === 0) {
    console.log("[MySQL] Seeding default companies...");
    for (const c of defaultCompanies) {
      await pool.query(
        "INSERT INTO companias (id, nombreComercial, razonSocial, tipoIdentificacion, identificacion, correoEmisor, ivaPorDefecto, colorPrimario, colorSidebar, logoUrl, actividadEconomica, perfilCompania) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [c.id, c.nombreComercial, c.razonSocial, c.tipoIdentificacion, c.identificacion, c.correoEmisor, c.ivaPorDefecto, c.colorPrimario, c.colorSidebar, c.logoUrl, c.actividadEconomica, c.perfilCompania]
      );
    }
  }

  const [usersRows] = await pool.query("SELECT COUNT(*) as count FROM usuarios");
  if ((usersRows as any)[0].count === 0 && process.env.NODE_ENV === "production") {
    console.warn("[MySQL] Tabla usuarios vacía en producción: no se siembran los usuarios de demostración (contraseña conocida).");
  } else if ((usersRows as any)[0].count === 0) {
    console.log("[MySQL] Seeding default users...");
    for (const u of defaultUsers) {
      await pool.query(
        "INSERT INTO usuarios (id, idCompania, nombre, usuario, correo, contrasena, rol) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [u.id, u.idCompania, u.nombre, u.usuario, u.correo, u.contrasena, u.rol]
      );
    }
  }

  const [patientsRows] = await pool.query("SELECT COUNT(*) as count FROM pacientes");
  if ((patientsRows as any)[0].count === 0) {
    console.log("[MySQL] Seeding default patients...");
    for (const p of defaultPatients) {
      await pool.query(
        "INSERT INTO pacientes (id, idCompania, nombreCompleto, fechaNacimiento, edad, ocupacion, correoElectronico, situacionVivienda, tipoIdentificacion, identificacion, telefono, provinciaId, cantonId, distritoId, otrasSenas, diabetes, hipertension, gastritis, estrenimiento, alergiasAlimentarias, fracturas, esguinces, cirugiasOrtopedicas, actividadFisica) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [p.id, p.idCompania, p.nombreCompleto, p.fechaNacimiento, p.edad, p.ocupacion, p.correoElectronico, p.situacionVivienda, p.tipoIdentificacion, p.identificacion, p.telefono, p.provinciaId, p.cantonId, p.distritoId, p.otrasSenas, p.diabetes ? 1 : 0, p.hipertension ? 1 : 0, p.gastritis ? 1 : 0, p.estrenimiento ? 1 : 0, p.alergiasAlimentarias, p.fracturas, p.esguinces, p.cirugiasOrtopedicas, p.actividadFisica]
      );
    }
  }

  const [consultationsRows] = await pool.query("SELECT COUNT(*) as count FROM consultas");
  if ((consultationsRows as any)[0].count === 0) {
    console.log("[MySQL] Seeding default consultations...");
    for (const con of defaultConsultations) {
      await pool.query(
        "INSERT INTO consultas (id, idPaciente, idCompania, fecha, tipo, motivo, horasSueno, compromiso, anotacionesGenerales) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [con.id, con.idPaciente, con.idCompania, con.fecha, con.tipo, con.motivo, con.horasSueno, con.compromiso, con.anotacionesGenerales]
      );
    }
  }

  const [citasRows] = await pool.query("SELECT COUNT(*) as count FROM citas");
  if ((citasRows as any)[0].count === 0) {
    console.log("[MySQL] Seeding default appointments...");
    for (const ct of defaultCitas) {
      await pool.query(
        "INSERT INTO citas (id, idCompania, idPaciente, idUsuarioNutricionista, idConsulta, fechaHora, duracionMinutos, estadoCita, notas, confirmacionEnviadaEn, recordatorioEnviadoEn, cancelacionEnviadaEn) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [ct.id, ct.idCompania, ct.idPaciente, ct.idUsuarioNutricionista, ct.idConsulta || null, ct.fechaHora, ct.duracionMinutos, ct.estadoCita, ct.notas || '', ct.confirmacionEnviadaEn || null, ct.recordatorioEnviadoEn || null, ct.cancelacionEnviadaEn || null]
      );
    }
  }

  const [smtpRows] = await pool.query("SELECT COUNT(*) as count FROM compania_smtp_config");
  if ((smtpRows as any)[0].count === 0) {
    console.log("[MySQL] Seeding default SMTP configs...");
    for (const s of defaultSmtpConfigs) {
      await pool.query(
        "INSERT INTO compania_smtp_config (id, idCompania, proveedor, smtpHost, smtpPort, smtpSeguridad, smtpUsuario, smtpPasswordCifrado, remitenteNombre, remitenteCorreo, recordatorioHorasAntes, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [s.id, s.idCompania, s.proveedor, s.smtpHost, s.smtpPort, s.smtpSeguridad, s.smtpUsuario, s.smtpPasswordCifrado, s.remitenteNombre, s.remitenteCorreo, s.recordatorioHorasAntes, s.activo ? 1 : 0]
      );
    }
  }

  const [logRows] = await pool.query("SELECT COUNT(*) as count FROM notification_logs");
  if ((logRows as any)[0].count === 0) {
    console.log("[MySQL] Seeding default notification logs...");
    for (const l of defaultNotificationLogs) {
      await pool.query(
        "INSERT INTO notification_logs (id, idCompania, idCita, tipo, destinatario, asunto, cuerpo, enviadoEn) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [l.id, l.idCompania, l.idCita, l.tipo, l.destinatario, l.asunto, l.cuerpo, l.enviadoEn]
      );
    }
  }
}

const DIAS_SEMANA: Array<keyof HorarioAtencion> = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];

function horarioDelDia(horario: HorarioAtencion | string | null | undefined, fecha: string): { abre: string | null; cierra: string | null } {
  // mysql2 puede devolver la columna JSON como string sin parsear según el
  // driver/versión; se acepta ambas formas aquí en vez de asumir una.
  const parsed = typeof horario === "string" ? JSON.parse(horario) : horario;
  const efectivo: HorarioAtencion = parsed || DEFAULT_HORARIO_ATENCION;
  const diaSemana = DIAS_SEMANA[new Date(`${fecha}T00:00:00`).getDay()];
  return efectivo[diaSemana] ?? { abre: null, cierra: null };
}

// Tramos de atención de un día para un tipo de visita. Para DOMICILIO, si la empresa configuró un
// horario propio (algún tramo en la semana) se usa ese (puede ser [] = sin atención ese día); en
// cualquier otro caso se usa el horario de atención general (un único tramo, o [] si cerrado).
function tramosDelDia(
  company: { horarioAtencion?: HorarioAtencion | string | null; horarioDomicilio?: HorarioDomicilio | null } | undefined,
  fecha: string,
  tipoVisita: "CONSULTORIO" | "DOMICILIO"
): Array<{ abre: string; cierra: string }> {
  const hd = company?.horarioDomicilio;
  if (tipoVisita === "DOMICILIO" && hd && HORARIO_DIAS.some(d => (hd[d]?.length ?? 0) > 0)) {
    const diaSemana = DIAS_SEMANA[new Date(`${fecha}T00:00:00`).getDay()];
    return [...(hd[diaSemana] ?? [])].sort((a, b) => (a.abre < b.abre ? -1 : a.abre > b.abre ? 1 : 0));
  }
  const { abre, cierra } = horarioDelDia(company?.horarioAtencion, fecha);
  return abre && cierra ? [{ abre, cierra }] : [];
}

// `pasoMinutos` viene de la configuración de la clínica (companias.reservaPasoMinutos).
function generarSlotsCandidatos(tramos: Array<{ abre: string; cierra: string }>, pasoMinutos: number): string[] {
  const slots = new Set<string>();
  for (const { abre, cierra } of tramos) {
    let [h, m] = abre.split(":").map(Number);
    const [hFin, mFin] = cierra.split(":").map(Number);
    while (h < hFin || (h === hFin && m < mFin)) {
      slots.add(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
      m += pasoMinutos;
      while (m >= 60) { m -= 60; h += 1; }
    }
  }
  return [...slots].sort();
}

/** Duración de una cita sin servicio elegido, según el tipo de visita, de la configuración de la clínica. */
function duracionPorTipoVisita(config: ConfigReserva, tipoVisita: "CONSULTORIO" | "DOMICILIO"): number {
  return tipoVisita === "DOMICILIO" ? config.duracionDomicilioMin : config.duracionConsultorioMin;
}

// slotLibre / haySolapeConCitas / validarTransicionEstado viven en server/citasReglas.ts (puras y
// con tests). Las citas CANCELADAS no ocupan agenda.

// Error con código HTTP para abortar POST /api/citas desde dentro de la transacción.
class CitaError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/**
 * Punto de origen del traslado hacia una cita a domicilio: la cita DOMICILIO anterior del mismo día
 * del profesional (con coordenadas); si no hay, la ubicación base del profesional. Devuelve null si
 * el profesional no tiene ubicación base y no hay cita anterior con coordenadas.
 */
async function origenTrasladoCita(params: {
  profesional: any;
  idProfesional: number;
  fechaHora: string; // "YYYY-MM-DDTHH:MM"
  excluirIdCita?: number | null;
}): Promise<{ origenLat: number; origenLng: number } | null> {
  const { profesional, idProfesional, fechaHora, excluirIdCita } = params;
  const fecha = fechaHora.slice(0, 10);
  let citasDelDia: any[];
  if (dbConnected && pool) {
    const [rows] = await pool.query("SELECT * FROM citas WHERE idUsuarioNutricionista = ? AND fechaHora LIKE ? AND estadoCita <> 'CANCELADA'", [idProfesional, `${fecha}%`]);
    citasDelDia = rows as any[];
  } else {
    citasDelDia = localCitas.filter(c => c.idUsuarioNutricionista === idProfesional && c.fechaHora.startsWith(fecha) && c.estadoCita !== "CANCELADA");
  }
  const citaAnterior = citasDelDia
    .filter(c => (excluirIdCita == null || c.id !== excluirIdCita) && c.fechaHora < fechaHora)
    .sort((a, b) => (a.fechaHora < b.fechaHora ? 1 : -1))[0];
  // mysql2 devuelve las columnas DECIMAL como strings: se fuerza parseFloat.
  if (citaAnterior && citaAnterior.tipoVisita === "DOMICILIO" && citaAnterior.pacienteLat != null && citaAnterior.pacienteLng != null) {
    return { origenLat: parseFloat(citaAnterior.pacienteLat), origenLng: parseFloat(citaAnterior.pacienteLng) };
  }
  if (profesional.ubicacionLat == null || profesional.ubicacionLng == null) return null;
  return { origenLat: parseFloat(profesional.ubicacionLat), origenLng: parseFloat(profesional.ubicacionLng) };
}

/**
 * Traslado de una visita a domicilio en los flujos públicos (reserva en línea y reprogramación desde el enlace de
 * gestión): origen según la cita previa del día, cálculo con Google y tope del profesional. Devuelve el tiempo en
 * minutos o el error (status y mensaje para el usuario) que el llamador debe responder.
 */
async function calcularTrasladoDomicilioPublico(params: {
  profesional: any;
  idProfesional: number;
  fechaHora: string;
  pacienteLat: number;
  pacienteLng: number;
  excluirIdCita?: number | null;
}): Promise<{ tiempoTrasladoMinutos: number | null; error: { status: number; mensaje: string } | null }> {
  const origen = await origenTrasladoCita({
    profesional: params.profesional, idProfesional: params.idProfesional, fechaHora: params.fechaHora, excluirIdCita: params.excluirIdCita
  });
  if (!origen) {
    return { tiempoTrasladoMinutos: null, error: { status: 400, mensaje: "Este profesional no tiene ubicación configurada para visitas a domicilio." } };
  }
  let tiempo: number;
  try {
    // mysql2 devuelve columnas DECIMAL como strings, no numbers: los valores ya llegan como number.
    tiempo = await calcularTiempoTrasladoMinutos({
      origenLat: origen.origenLat, origenLng: origen.origenLng, destinoLat: params.pacienteLat, destinoLng: params.pacienteLng
    });
  } catch (err: any) {
    if (err instanceof TrasladoNoCalculableError) {
      return { tiempoTrasladoMinutos: null, error: { status: 400, mensaje: mensajeErrorPublico(err) } };
    }
    if (err instanceof TrasladoServicioNoDisponibleError) {
      console.error("[reserva pública] Servicio de traslado no disponible:", err.message);
      return { tiempoTrasladoMinutos: null, error: { status: 503, mensaje: MENSAJE_TRASLADO_NO_DISPONIBLE } };
    }
    throw err;
  }
  if (tiempo > params.profesional.maxTiempoTrasladoMinutos) {
    return {
      tiempoTrasladoMinutos: null,
      error: { status: 400, mensaje: `El tiempo de traslado estimado (${tiempo} min) supera el máximo que este profesional acepta (${params.profesional.maxTiempoTrasladoMinutos} min).` }
    };
  }
  return { tiempoTrasladoMinutos: tiempo, error: null };
}

// Datos de identificación de un paciente existente que están vacíos y que la solicitud pública puede
// completar. Nunca devuelve campos que ya tienen valor (columnas fijas: seguras para SQL). NO incluye
// el correo ni el teléfono: una reserva anónima no puede cambiar ni completar el contacto de un
// paciente registrado (la clínica lo verifica a partir de las notas de la cita).
function camposVaciosDelPaciente(existente: any, enviado: any): Record<string, any> {
  const resultado: Record<string, any> = {};
  for (const campo of ["nombreCompleto", "tipoIdentificacion", "fechaNacimiento"]) {
    const actual = existente?.[campo];
    const vacio = actual == null || (typeof actual === "string" && actual.trim() === "");
    const nuevo = enviado?.[campo];
    if (campo === "fechaNacimiento" && !esFechaNacimientoValida(typeof nuevo === "string" ? nuevo.trim() : nuevo)) continue;
    if (vacio && typeof nuevo === "string" && nuevo.trim() !== "") resultado[campo] = nuevo.trim();
  }
  return resultado;
}

// Un paciente nuevo sí necesita todos sus datos de contacto (uno existente no los envía).
/**
 * Identificación normalizada del paciente de una reserva pública, para buscarlo. Si queda vacía (p. ej. «-» o
 * espacios) lanza el mismo 400 de datos faltantes: nunca se busca, para no ligar la reserva a un paciente sin cédula.
 */
function identificacionPublicaNormalizada(pac: any): string {
  const normalizada = normalizarIdentificacion(typeof pac?.identificacion === "string" ? pac.identificacion : "");
  if (!normalizada) throw new CitaError(400, "Faltan datos del paciente: nombre, correo, teléfono y fecha de nacimiento son obligatorios.");
  return normalizada;
}

function validarDatosPacienteNuevo(pac: any): void {
  for (const campo of ["identificacion", "nombreCompleto", "correoElectronico", "telefono", "tipoIdentificacion", "fechaNacimiento"]) {
    if (typeof pac?.[campo] !== "string" || pac[campo].trim() === "") {
      throw new CitaError(400, "Faltan datos del paciente: nombre, correo, teléfono y fecha de nacimiento son obligatorios.");
    }
  }
  if (!esCorreoValido(pac.correoElectronico)) throw new CitaError(400, "El correo electrónico no tiene un formato válido.");
  if (!esTelefonoValido(pac.telefono)) throw new CitaError(400, "El teléfono no es válido: use entre 8 y 15 dígitos.");
  if (!esFechaNacimientoValida(pac.fechaNacimiento.trim())) throw new CitaError(400, "La fecha de nacimiento no es válida (use AAAA-MM-DD y no una fecha futura).");
}

// Límite por IP en memoria (ventana fija). Cada endpoint público tiene su propio mapa; el máximo y la
// ventana de la reserva en línea vienen de parametros_sistema.
type ContadoresPorIp = Map<string, { desde: number; cuenta: number }>;
function excedeLimitePorIp(contadores: ContadoresPorIp, ip: string, max: number, ventanaMs: number): boolean {
  const ahora = Date.now();
  if (contadores.size > 5000) {
    for (const [k, v] of contadores) if (ahora - v.desde > ventanaMs) contadores.delete(k);
  }
  const e = contadores.get(ip);
  if (!e || ahora - e.desde > ventanaMs) {
    contadores.set(ip, { desde: ahora, cuenta: 1 });
    return false;
  }
  e.cuenta += 1;
  return e.cuenta > max;
}

// Consulta pública de pacientes por cédula (anti-enumeración).
const CONSULTA_PACIENTE_MAX = 20;
const CONSULTA_PACIENTE_VENTANA_MS = 15 * 60 * 1000;
const consultasPacientePorIp: ContadoresPorIp = new Map();
function excedeLimiteConsultaPaciente(ip: string): boolean {
  return excedeLimitePorIp(consultasPacientePorIp, ip, CONSULTA_PACIENTE_MAX, CONSULTA_PACIENTE_VENTANA_MS);
}
const reservasPublicasPorIp: ContadoresPorIp = new Map();
const disponibilidadPublicaPorIp: ContadoresPorIp = new Map();
const gestionPublicaPorIp: ContadoresPorIp = new Map();

// `ownIdColumn` es obligatorio a propósito: antes esta función adivinaba probando
// id_usuario/id_paciente/id_consulta/id_cita/id_servicio/id_factura/id_compania en un orden
// fijo y usaba la primera que no fuera null. Eso rompía cualquier tabla que tuviera SU PROPIA
// pk y ADEMÁS una FK hacia otra tabla con nombre anterior en esa lista — p.ej. una fila de
// `consultas` trae tanto `id_consulta` (su pk real) como `id_paciente` (FK al paciente); como
// `id_paciente` se probaba antes, `.id` terminaba siendo el id del PACIENTE, no el de la
// consulta (bug real: "Reabrir Consulta" fallaba con 404 en la segunda llamada porque el
// frontend mandaba el id equivocado). Al exigir la columna aquí, TypeScript obliga a declarar
// explícitamente cuál es la pk propia de cada tabla en cada punto de uso.
function normalizeRow(row: any, ownIdColumn: string): any {
  if (!row) return row;
  const copy = { ...row };

  if (copy[ownIdColumn] != null && copy.id == null) copy.id = copy[ownIdColumn];

  // Tras la Fase 5 ya no hay columnas duplicadas que traducir: cada concepto vive en una sola
  // columna, con el nombre camelCase que usa la app. Lo único que sigue haciendo esta función es
  // exponer la pk propia de cada tabla (que sí conserva su nombre snake_case) como `.id`.

  return copy;
}

// --- Normalización Fase 2: evaluacion_antropometrica/bioquimica/dietetica ---
// Estas 3 tablas legadas de ConsultorioDB_schema.sql calzan campo por campo (mismo nombre) con
// lo que la app ya guardaba como JSON en consultas.evaluacionAntropometrica/Bioquimica/Dietetica
// — por eso no hace falta traducir nombres, solo mover el storage de columna JSON a tabla propia.
// `porcentaje_grasa_corporal` se agregó en Fase 3: es el único campo del antiguo JSON
// consultas.antropometria que no existía ya aquí ("Grasa Corporal (%)" del formulario es un
// input distinto de "Grasa Balanza (%)" → porcentaje_grasa_balanza). Los otros 8 campos de ese
// JSON eran duplicados literales de columnas de esta tabla — ver reconstruirEvaluaciones.
const EVAL_ANTROPOMETRICA_COLS = ['peso', 'talla', 'imc', 'c_muneca', 'porcentaje_grasa_balanza',
  'porcentaje_grasa_corporal', 'grasa_visceral',
  'porcentaje_agua', 'masa_muscular', 'kg_magros', 'masa_osea', 'tmb', 'edad_metabolica', 'cintura',
  'circunferencia_abdominal', 'pliegue_triceps', 'pliegue_subescapular', 'pliegue_biceps', 'pliegue_cresta_iliaca',
  'pliegue_supraespinal', 'pliegue_abdominal', 'pliegue_muslo_medio', 'pliegue_pierna_medial',
  'perimetro_brazo_relajado', 'perimetro_brazo_contraido'];
const EVAL_BIOQUIMICA_COLS = ['indice_homa', 'hb1ac_glicosilada', 'vit_d', 'glicemia', 'insulinemia', 'hematocrito',
  'hemoglobina', 'albumina', 'acido_urico', 'trigliceridos', 'colesterol_total', 'colesterol_hdl', 'colesterol_ldl',
  'intolerancias_alimentarias', 'alergias'];
const EVAL_DIETETICA_COLS = ['tiempos_comida', 'lugar_consumo', 'quien_prepara', 'calificacion_apetito', 'tipo_grasas',
  'coccion_asado', 'coccion_fritura', 'coccion_hervido', 'coccion_plancha', 'coccion_vapor', 'coccion_freidora_aire',
  'agrega_sal', 'consume_azucar', 'utiliza_edulcorante', 'dietas_anteriores', 'consume_agua', 'cantidad_agua',
  'alimentos_no_consume', 'alimentos_preferidos'];
const EVAL_DIETETICA_BOOL_COLS = new Set(['coccion_asado', 'coccion_fritura', 'coccion_hervido', 'coccion_plancha',
  'coccion_vapor', 'coccion_freidora_aire', 'agrega_sal', 'consume_azucar', 'utiliza_edulcorante', 'consume_agua']);

// --- Normalización Fase 2b: composicion_segmentada ---
// Tabla legada EAV: "Grasa" y "Musculo" son dos filas separadas (tipo_medicion), no un objeto
// con ambos como en el JSON — de ahí los dos alias de JOIN (cg/cm) en vez de uno solo.
const COMPOSICION_COLS = ['total', 'mano_izquierda', 'mano_derecha', 'pierna_derecha', 'pierna_izquierda', 'tronco'];

// --- Normalización Fase 2c: estilo_vida ---
// La tabla legada originalmente tenía PRIMARY KEY (id_paciente) — un registro por paciente para
// siempre — pero la app guarda esto por consulta (verificado: una consulta nueva no hereda el
// estiloVida de una anterior). Se alteró la tabla (ver .scratch/apply_fase2c.cjs) para tener
// UNIQUE KEY (id_consulta) en su lugar, preservando el comportamiento actual exacto.
const ESTILO_VIDA_COLS = ['realiza_ejercicio', 'tiempo_entrenar', 'hace_cuanto_entrena', 'hora_entreno',
  'tipo_ejercicio', 'frecuencia_ejercicio_semana', 'duracion_ejercicio', 'suplementos', 'consume_alcohol',
  'tipo_alcohol', 'frecuencia_alcohol', 'cantidad_alcohol', 'fuma', 'frecuencia_fumado', 'cantidad_fumado'];
const ESTILO_VIDA_BOOL_COLS = new Set(['realiza_ejercicio', 'consume_alcohol', 'fuma']);

// --- Normalización Fase 2d: dietas_recetas ---
// A diferencia de las 3 evaluaciones (mismo nombre de campo), aquí sí hay que traducir: la tabla
// legada usa comida_1_desayuno/etc. (nombres del esquema original) donde el JSON usa
// desayuno/etc. prescripcionCalorica/macros no tenían columna en absoluto — se agregaron 12
// columnas nuevas (ver .scratch/apply_fase2d.cjs) porque esos dos sub-objetos se sumaron a
// `dieta` en una sesión posterior a la creación del esquema legado.
const DIETA_COMIDA_MAP: [string, string][] = [
  ['totalCalorias', 'total_calorias'], ['desayuno', 'comida_1_desayuno'], ['meriendaManana', 'comida_2_merienda_manana'],
  ['almuerzo', 'comida_3_almuerzo'], ['meriendaTarde', 'comida_4_merienda_tarde'], ['cena', 'comida_5_cena'],
  ['indicaciones', 'indicaciones_adicionales']
];
const DIETA_PRESCRIPCION_MAP: [string, string][] = [
  ['formula', 'formula'], ['tmb', 'tmb'], ['diasDescanso', 'dias_descanso'], ['diasEntrenamiento', 'dias_entrenamiento'],
  ['factorActividadDescanso', 'factor_actividad_descanso'], ['factorActividadEntreno', 'factor_actividad_entreno'],
  ['promedioMantenimiento', 'promedio_mantenimiento'], ['direccion', 'direccion'], ['porcentaje', 'porcentaje']
];
const DIETA_MACRO_MAP: [string, string][] = [
  ['carbohidratosPct', 'macro_carbohidratos_pct'], ['proteinasPct', 'macro_proteinas_pct'], ['grasasPct', 'macro_grasas_pct']
];

// --- Normalización Fase 2e: fisioterapia_evaluaciones ---
// Sin tabla legada equivalente — se creó una tabla nueva (ver .scratch/apply_fase2e.cjs). A
// diferencia de las 3 evaluaciones de Fase 2 (mismo nombre de campo), aquí sí hay que traducir
// camelCase → snake_case porque es una tabla propia de esta app, no heredada.
const FISIOTERAPIA_MAP: [string, string][] = [
  ['mecanismoLesion', 'mecanismo_lesion'], ['diagnosticoMedico', 'diagnostico_medico'], ['evaDolor', 'eva_dolor'],
  ['zonaDolor', 'zona_dolor'], ['tipoDolor', 'tipo_dolor'], ['factoresAgravantes', 'factores_agravantes'],
  ['factoresAtenuantes', 'factores_atenuantes'], ['posturaObservaciones', 'postura_observaciones'],
  ['palpacionHallazgos', 'palpacion_hallazgos'], ['romMedido', 'rom_medido'], ['fuerzaDaniels', 'fuerza_daniels'],
  ['pruebasEspeciales', 'pruebas_especiales'], ['agentesFisicos', 'agentes_fisicos'], ['terapiaManual', 'terapia_manual'],
  ['ejercicioTerapeutico', 'ejercicio_terapeutico'], ['sesionesSugeridas', 'sesiones_sugeridas'],
  ['soapSubjetivo', 'soap_subjetivo'], ['soapObjetivo', 'soap_objetivo'], ['soapAnalisis', 'soap_analisis'],
  ['soapPlan', 'soap_plan']
];

const CONSULTA_EVAL_SELECT = [
  'c.*',
  ...EVAL_ANTROPOMETRICA_COLS.map(col => `ea.${col} AS ea_${col}`),
  ...EVAL_BIOQUIMICA_COLS.map(col => `eb.${col} AS eb_${col}`),
  ...EVAL_DIETETICA_COLS.map(col => `ed.${col} AS ed_${col}`),
  ...COMPOSICION_COLS.map(col => `cg.${col} AS cg_${col}`), 'cg.calificacion_grasa AS cg_calificacion_grasa',
  ...COMPOSICION_COLS.map(col => `cm.${col} AS cm_${col}`),
  ...ESTILO_VIDA_COLS.map(col => `ev.${col} AS ev_${col}`),
  ...[...DIETA_COMIDA_MAP, ...DIETA_PRESCRIPCION_MAP, ...DIETA_MACRO_MAP].map(([, col]) => `dr.${col} AS dr_${col}`),
  ...FISIOTERAPIA_MAP.map(([, col]) => `fi.${col} AS fi_${col}`)
].join(', ');

const CONSULTA_EVAL_JOIN = "LEFT JOIN evaluacion_antropometrica ea ON ea.id_consulta = c.id_consulta " +
  "LEFT JOIN evaluacion_bioquimica eb ON eb.id_consulta = c.id_consulta " +
  "LEFT JOIN evaluacion_dietetica ed ON ed.id_consulta = c.id_consulta " +
  "LEFT JOIN composicion_segmentada cg ON cg.id_consulta = c.id_consulta AND cg.tipo_medicion = 'Grasa' " +
  "LEFT JOIN composicion_segmentada cm ON cm.id_consulta = c.id_consulta AND cm.tipo_medicion = 'Musculo' " +
  "LEFT JOIN estilo_vida ev ON ev.id_consulta = c.id_consulta " +
  "LEFT JOIN dietas_recetas dr ON dr.id_consulta = c.id_consulta " +
  "LEFT JOIN fisioterapia_evaluaciones fi ON fi.id_consulta = c.id_consulta";

// Reconstruye los objetos anidados que el frontend espera a partir de las columnas con
// prefijo (ea_/eb_/ed_/cg_/cm_/ev_/dr_/fi_) que trae una fila leída con CONSULTA_EVAL_SELECT + CONSULTA_EVAL_JOIN.
// Devuelve `undefined` para el objeto completo si la consulta no tiene fila en esa tabla hija
// (LEFT JOIN sin match trae todas sus columnas en NULL) — mismo comportamiento que un JSON `null`.
function reconstruirEvaluaciones(row: any): {
  evaluacionAntropometrica: any; evaluacionBioquimica: any; evaluacionDietetica: any; composicionSegmentada: any; estiloVida: any; dieta: any; fisioterapia: any; antropometria: any;
} {
  const pick = (prefix: string, cols: string[], boolCols?: Set<string>) => {
    const hasAny = cols.some(c => row[`${prefix}_${c}`] != null);
    if (!hasAny) return undefined;
    const obj: any = {};
    for (const c of cols) {
      const v = row[`${prefix}_${c}`];
      obj[c] = boolCols?.has(c) ? (v == null ? undefined : Boolean(v)) : v;
    }
    return obj;
  };
  const grasa = pick('cg', [...COMPOSICION_COLS, 'calificacion_grasa']);
  const musculo = pick('cm', COMPOSICION_COLS);

  const pickMapped = (prefix: string, map: [string, string][]) => {
    const hasAny = map.some(([, col]) => row[`${prefix}_${col}`] != null);
    if (!hasAny) return undefined;
    const obj: any = {};
    for (const [jsonKey, col] of map) obj[jsonKey] = row[`${prefix}_${col}`];
    return obj;
  };
  const dietaBase = pickMapped('dr', DIETA_COMIDA_MAP);
  const dieta = dietaBase ? {
    ...dietaBase,
    prescripcionCalorica: pickMapped('dr', DIETA_PRESCRIPCION_MAP),
    macros: pickMapped('dr', DIETA_MACRO_MAP)
  } : undefined;

  // `antropometria` (Fase 3) no tiene tabla propia: es una vista derivada de las mismas columnas
  // de evaluacion_antropometrica que ya trae el JOIN. Antes era una columna JSON aparte que
  // duplicaba 8 de estos 9 campos y podía divergir; ahora ambas formas leen la misma fila.
  const ea = pick('ea', EVAL_ANTROPOMETRICA_COLS);
  const antropometria = ea ? {
    peso: ea.peso,
    talla: ea.talla,
    imc: ea.imc,
    grasaCorporal: ea.porcentaje_grasa_corporal,
    grasaVisceral: ea.grasa_visceral,
    masaMuscular: ea.masa_muscular,
    masaOsea: ea.masa_osea,
    cintura: ea.cintura,
    abdominal: ea.circunferencia_abdominal
  } : undefined;

  return {
    evaluacionAntropometrica: ea,
    evaluacionBioquimica: pick('eb', EVAL_BIOQUIMICA_COLS),
    evaluacionDietetica: pick('ed', EVAL_DIETETICA_COLS, EVAL_DIETETICA_BOOL_COLS),
    composicionSegmentada: (grasa || musculo) ? { grasa, musculo } : undefined,
    estiloVida: pick('ev', ESTILO_VIDA_COLS, ESTILO_VIDA_BOOL_COLS),
    dieta,
    fisioterapia: pickMapped('fi', FISIOTERAPIA_MAP),
    antropometria
  };
}

// Upsert/borrado de las 3 evaluaciones dentro de la misma transacción que guarda `consultas` —
// si con.evaluacionXxx viene null/ausente se borra la fila (equivalente a guardar JSON `null`).
async function guardarEvaluacionesConsulta(connection: any, idConsulta: number, con: any): Promise<void> {
  const ea = con.evaluacionAntropometrica;
  if (ea) {
    await connection.query(
      `INSERT INTO evaluacion_antropometrica (id_consulta, ${EVAL_ANTROPOMETRICA_COLS.join(', ')})
       VALUES (?, ${EVAL_ANTROPOMETRICA_COLS.map(() => '?').join(', ')})
       ON DUPLICATE KEY UPDATE ${EVAL_ANTROPOMETRICA_COLS.map(c => `${c} = VALUES(${c})`).join(', ')}`,
      [idConsulta, ...EVAL_ANTROPOMETRICA_COLS.map(c => {
        // "Grasa Corporal (%)" es el único campo del antiguo JSON que no estaba ya en esta tabla.
        // El formulario lo manda dentro de con.antropometria, así que esa forma tiene precedencia:
        // es la que el usuario edita. Se acepta también dentro de evaluacionAntropometrica para no
        // atarnos a esa forma, pero como fallback — si ganara, un round-trip leer→modificar→guardar
        // reescribiría el valor viejo que el GET devolvió, descartando el cambio del usuario.
        // Los otros 8 campos de con.antropometria se ignoran: duplican columnas de esta tabla.
        if (c === 'porcentaje_grasa_corporal') {
          return con.antropometria?.grasaCorporal ?? ea.porcentaje_grasa_corporal ?? null;
        }
        return ea[c] ?? null;
      })]
    );
  } else {
    await connection.query("DELETE FROM evaluacion_antropometrica WHERE id_consulta = ?", [idConsulta]);
  }

  const eb = con.evaluacionBioquimica;
  if (eb) {
    await connection.query(
      `INSERT INTO evaluacion_bioquimica (id_consulta, ${EVAL_BIOQUIMICA_COLS.join(', ')})
       VALUES (?, ${EVAL_BIOQUIMICA_COLS.map(() => '?').join(', ')})
       ON DUPLICATE KEY UPDATE ${EVAL_BIOQUIMICA_COLS.map(c => `${c} = VALUES(${c})`).join(', ')}`,
      [idConsulta, ...EVAL_BIOQUIMICA_COLS.map(c => eb[c] ?? null)]
    );
  } else {
    await connection.query("DELETE FROM evaluacion_bioquimica WHERE id_consulta = ?", [idConsulta]);
  }

  const ed = con.evaluacionDietetica;
  if (ed) {
    await connection.query(
      `INSERT INTO evaluacion_dietetica (id_consulta, ${EVAL_DIETETICA_COLS.join(', ')})
       VALUES (?, ${EVAL_DIETETICA_COLS.map(() => '?').join(', ')})
       ON DUPLICATE KEY UPDATE ${EVAL_DIETETICA_COLS.map(c => `${c} = VALUES(${c})`).join(', ')}`,
      [idConsulta, ...EVAL_DIETETICA_COLS.map(c => {
        const v = ed[c];
        return typeof v === 'boolean' ? (v ? 1 : 0) : (v ?? null);
      })]
    );
  } else {
    await connection.query("DELETE FROM evaluacion_dietetica WHERE id_consulta = ?", [idConsulta]);
  }

  const cs = con.composicionSegmentada;
  const grasa = cs?.grasa;
  if (grasa) {
    await connection.query(
      `INSERT INTO composicion_segmentada (id_consulta, tipo_medicion, ${COMPOSICION_COLS.join(', ')}, calificacion_grasa)
       VALUES (?, 'Grasa', ${COMPOSICION_COLS.map(() => '?').join(', ')}, ?)
       ON DUPLICATE KEY UPDATE ${COMPOSICION_COLS.map(c => `${c} = VALUES(${c})`).join(', ')}, calificacion_grasa = VALUES(calificacion_grasa)`,
      [idConsulta, ...COMPOSICION_COLS.map(c => grasa[c] ?? null), grasa.calificacion_grasa ?? null]
    );
  } else {
    await connection.query("DELETE FROM composicion_segmentada WHERE id_consulta = ? AND tipo_medicion = 'Grasa'", [idConsulta]);
  }

  const musculo = cs?.musculo;
  if (musculo) {
    await connection.query(
      `INSERT INTO composicion_segmentada (id_consulta, tipo_medicion, ${COMPOSICION_COLS.join(', ')})
       VALUES (?, 'Musculo', ${COMPOSICION_COLS.map(() => '?').join(', ')})
       ON DUPLICATE KEY UPDATE ${COMPOSICION_COLS.map(c => `${c} = VALUES(${c})`).join(', ')}`,
      [idConsulta, ...COMPOSICION_COLS.map(c => musculo[c] ?? null)]
    );
  } else {
    await connection.query("DELETE FROM composicion_segmentada WHERE id_consulta = ? AND tipo_medicion = 'Musculo'", [idConsulta]);
  }

  const ev = con.estiloVida;
  if (ev) {
    await connection.query(
      `INSERT INTO estilo_vida (id_paciente, id_consulta, ${ESTILO_VIDA_COLS.join(', ')})
       VALUES (?, ?, ${ESTILO_VIDA_COLS.map(() => '?').join(', ')})
       ON DUPLICATE KEY UPDATE ${ESTILO_VIDA_COLS.map(c => `${c} = VALUES(${c})`).join(', ')}`,
      [parseInt(con.idPaciente), idConsulta, ...ESTILO_VIDA_COLS.map(c => {
        const v = ev[c];
        return typeof v === 'boolean' ? (v ? 1 : 0) : (v ?? null);
      })]
    );
  } else {
    await connection.query("DELETE FROM estilo_vida WHERE id_consulta = ?", [idConsulta]);
  }

  const dieta = con.dieta;
  if (dieta) {
    const mapaCompleto = [...DIETA_COMIDA_MAP, ...DIETA_PRESCRIPCION_MAP, ...DIETA_MACRO_MAP];
    const cols = mapaCompleto.map(([, col]) => col);
    const valores = mapaCompleto.map(([jsonKey, col]) => {
      const v = col.startsWith('macro_') ? dieta.macros?.[jsonKey]
        : DIETA_PRESCRIPCION_MAP.some(([k]) => k === jsonKey) ? dieta.prescripcionCalorica?.[jsonKey]
        : dieta[jsonKey];
      return v ?? null;
    });
    await connection.query(
      `INSERT INTO dietas_recetas (id_paciente, id_consulta, ${cols.join(', ')})
       VALUES (?, ?, ${cols.map(() => '?').join(', ')})
       ON DUPLICATE KEY UPDATE ${cols.map(c => `${c} = VALUES(${c})`).join(', ')}`,
      [parseInt(con.idPaciente), idConsulta, ...valores]
    );
  } else {
    await connection.query("DELETE FROM dietas_recetas WHERE id_consulta = ?", [idConsulta]);
  }

  const fisio = con.fisioterapia;
  if (fisio) {
    const cols = FISIOTERAPIA_MAP.map(([, col]) => col);
    const CAMPOS_VACIO_NULL = ['evaDolor', 'zonaDolor', 'tipoDolor', 'sesionesSugeridas'];
    const valores = FISIOTERAPIA_MAP.map(([jsonKey]) => {
      const v = fisio[jsonKey];
      return v === '' && CAMPOS_VACIO_NULL.includes(jsonKey) ? null : (v ?? null);
    });
    await connection.query(
      `INSERT INTO fisioterapia_evaluaciones (id_consulta, ${cols.join(', ')})
       VALUES (?, ${cols.map(() => '?').join(', ')})
       ON DUPLICATE KEY UPDATE ${cols.map(c => `${c} = VALUES(${c})`).join(', ')}`,
      [idConsulta, ...valores]
    );
  } else {
    await connection.query("DELETE FROM fisioterapia_evaluaciones WHERE id_consulta = ?", [idConsulta]);
  }
}

// --- Normalización Fase 2e: compania_horario_atencion ---
// Sin tabla legada. A diferencia de las tablas de consultas, `companias` se lee en 17 sitios
// distintos de este archivo pero solo 2 consumen horarioAtencion — por eso esto NO se integra al
// JOIN genérico de consultas; es un fetch puntual que se llama solo donde hace falta.
const HORARIO_DIAS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'] as const;

async function fetchHorarioAtencionCompania(idCompania: number): Promise<any> {
  if (!pool) return undefined;
  const [rows] = await pool.query("SELECT * FROM compania_horario_atencion WHERE id_compania = ?", [idCompania]);
  const row = (rows as any[])[0];
  if (!row) return undefined;
  const horario: any = {};
  for (const dia of HORARIO_DIAS) {
    horario[dia] = { abre: row[`${dia}_abre`], cierra: row[`${dia}_cierra`] };
  }
  return horario;
}

async function guardarHorarioAtencionCompania(connection: any, idCompania: number, horario: any): Promise<void> {
  if (!horario) {
    await connection.query("DELETE FROM compania_horario_atencion WHERE id_compania = ?", [idCompania]);
    return;
  }
  const cols: string[] = [];
  const valores: any[] = [];
  for (const dia of HORARIO_DIAS) {
    cols.push(`${dia}_abre`, `${dia}_cierra`);
    valores.push(horario[dia]?.abre ?? null, horario[dia]?.cierra ?? null);
  }
  await connection.query(
    `INSERT INTO compania_horario_atencion (id_compania, ${cols.join(', ')})
     VALUES (?, ${cols.map(() => '?').join(', ')})
     ON DUPLICATE KEY UPDATE ${cols.map(c => `${c} = VALUES(${c})`).join(', ')}`,
    [idCompania, ...valores]
  );
}

// --- Horario propio (fraccionado) para citas a domicilio: compania_horario_domicilio ---
// Una fila por tramo (id_compania, dia, abre, cierra). Si la tabla aún no existe (migración sin
// aplicar), la lectura devuelve null y la escritura se omite sin romper el guardado de la empresa.
class HorarioDomicilioInvalidoError extends Error {}

const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function normalizarHorarioDomicilio(h: any): HorarioDomicilio | null {
  if (h == null) return null;
  if (typeof h !== "object" || Array.isArray(h)) throw new HorarioDomicilioInvalidoError("Horario a domicilio inválido.");
  const resultado = {} as HorarioDomicilio;
  for (const dia of HORARIO_DIAS) {
    const tramosEntrada = h[dia] ?? [];
    if (!Array.isArray(tramosEntrada)) throw new HorarioDomicilioInvalidoError(`Horario a domicilio inválido para ${dia}.`);
    const tramos = tramosEntrada.map((t: any) => ({ abre: String(t?.abre ?? ""), cierra: String(t?.cierra ?? "") }));
    for (const t of tramos) {
      if (!HHMM_REGEX.test(t.abre) || !HHMM_REGEX.test(t.cierra)) {
        throw new HorarioDomicilioInvalidoError(`Horario a domicilio (${dia}): use el formato HH:MM.`);
      }
      if (t.abre >= t.cierra) {
        throw new HorarioDomicilioInvalidoError(`Horario a domicilio (${dia}): la hora de apertura debe ser menor que la de cierre.`);
      }
    }
    tramos.sort((a: any, b: any) => (a.abre < b.abre ? -1 : a.abre > b.abre ? 1 : 0));
    for (let i = 1; i < tramos.length; i++) {
      if (tramos[i].abre < tramos[i - 1].cierra) {
        throw new HorarioDomicilioInvalidoError(`Horario a domicilio (${dia}): los tramos no pueden solaparse.`);
      }
    }
    resultado[dia] = tramos;
  }
  return resultado;
}

async function fetchHorarioDomicilioCompania(idCompania: number): Promise<HorarioDomicilio | null> {
  if (!pool) return null;
  let rows: any[];
  try {
    [rows] = (await pool.query("SELECT dia, abre, cierra FROM compania_horario_domicilio WHERE id_compania = ? ORDER BY abre", [idCompania])) as any;
  } catch (err: any) {
    if (err?.code === "ER_NO_SUCH_TABLE") return null;
    throw err;
  }
  if (rows.length === 0) return null;
  const horario = {} as HorarioDomicilio;
  for (const dia of HORARIO_DIAS) horario[dia] = [];
  for (const row of rows) {
    if ((HORARIO_DIAS as readonly string[]).includes(row.dia)) {
      horario[row.dia as DiaSemana].push({ abre: row.abre, cierra: row.cierra });
    }
  }
  return horario;
}

// `horario` ya debe venir validado con normalizarHorarioDomicilio. null = borrar (usar horario de atención).
async function guardarHorarioDomicilioCompania(idCompania: number, horario: HorarioDomicilio | null): Promise<void> {
  if (!pool) return;
  let connection: any;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    await connection.query("DELETE FROM compania_horario_domicilio WHERE id_compania = ?", [idCompania]);
    if (horario) {
      for (const dia of HORARIO_DIAS) {
        for (const t of horario[dia] ?? []) {
          await connection.query(
            "INSERT INTO compania_horario_domicilio (id_compania, dia, abre, cierra) VALUES (?, ?, ?, ?)",
            [idCompania, dia, t.abre, t.cierra]
          );
        }
      }
    }
    await connection.commit();
  } catch (err: any) {
    if (connection) { try { await connection.rollback(); } catch { /* sin transacción activa */ } }
    if (err?.code === "ER_NO_SUCH_TABLE") {
      console.warn("[horario-domicilio] La tabla compania_horario_domicilio no existe; se omite el guardado del horario a domicilio. Aplique la migración SQL.");
      return;
    }
    throw err;
  } finally {
    if (connection) connection.release();
  }
}

// --- Normalización Fase 2: factura_lineas ---
// Varios campos de la línea son derivables (ver server/haciendaFactura.ts::calcularLineas:
// subTotal = montoTotal − descuento, baseImponible === subTotal, impuestoNeto === montoIva) — se
// reconstruyen aquí en vez de tener columna propia. `numeroLinea` se deriva del orden de inserción.
function reconstruirLineaFactura(row: any, numeroLinea: number): any {
  const montoTotal = Number(row.monto_total);
  const montoIva = Number(row.monto_iva);
  const montoDescuento = Number(row.monto_descuento) || 0;
  const subTotal = redondearMonto(montoTotal - montoDescuento);
  return {
    idServicio: row.id_servicio,
    tipo: row.tipo,
    codigoCabys: row.codigo_cabys,
    detalle: row.detalle,
    unidadMedida: row.unidad_medida,
    cantidad: row.cantidad,
    precioUnitario: row.precio_unitario,
    porcentajeIva: row.porcentaje_iva,
    codigoTarifaIva: row.codigo_tarifa_iva,
    numeroLinea,
    montoTotal,
    montoDescuento,
    codigoDescuento: row.codigo_descuento ?? null,
    naturalezaDescuento: row.naturaleza_descuento ?? null,
    subTotal,
    baseImponible: subTotal,
    montoIva,
    impuestoNeto: montoIva,
    montoTotalLinea: redondearMonto(subTotal + montoIva)
  };
}

// Trae las líneas de varias facturas de una sola consulta (usado por GET /api/facturas y el
// reporte D-104), agrupadas por id_factura y en el orden en que se insertaron originalmente.
async function fetchLineasPorFactura(idsFactura: number[]): Promise<Map<number, any[]>> {
  const mapa = new Map<number, any[]>();
  if (!pool || idsFactura.length === 0) return mapa;
  const [rows] = await pool.query(
    "SELECT * FROM factura_lineas WHERE id_factura IN (?) ORDER BY id_factura ASC, id_linea ASC",
    [idsFactura]
  );
  for (const row of rows as any[]) {
    if (!mapa.has(row.id_factura)) mapa.set(row.id_factura, []);
    const lista = mapa.get(row.id_factura)!;
    lista.push(reconstruirLineaFactura(row, lista.length + 1));
  }
  return mapa;
}

// Inserta en lote las líneas calculadas de una factura/nota de crédito recién creada, dentro de
// la misma transacción que el INSERT de `facturas`.
async function guardarLineasFactura(connection: any, idFactura: number, lineas: any[]): Promise<void> {
  if (lineas.length === 0) return;
  const placeholders = lineas.map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").join(", ");
  const valores: any[] = [];
  for (const l of lineas) {
    valores.push(
      idFactura, l.idServicio ?? null, l.tipo, l.detalle, l.unidadMedida, l.codigoCabys ?? null,
      l.cantidad, l.precioUnitario, l.porcentajeIva, l.codigoTarifaIva, l.montoIva, l.montoTotal,
      Number(l.montoDescuento) || 0, Number(l.montoDescuento) > 0 ? l.codigoDescuento ?? null : null, Number(l.montoDescuento) > 0 ? l.naturalezaDescuento ?? null : null
    );
  }
  await connection.query(
    `INSERT INTO factura_lineas
      (id_factura, id_servicio, tipo, detalle, unidad_medida, codigo_cabys, cantidad, precio_unitario,
       porcentaje_iva, codigo_tarifa_iva, monto_iva, monto_total, monto_descuento, codigo_descuento, naturaleza_descuento)
     VALUES ${placeholders}`,
    valores
  );
}

// --- Normalización Fase 4: cuentas_pagar_lineas ---
// Equivalente del lado de compras de factura_lineas. A diferencia de aquella (tabla legada, todo
// snake_case), esta se creó para esta app y sigue la convención de su hermana cxp_pagos: nombre
// de tabla snake_case, columnas camelCase.

/** Trae los renglones de varias cuentas por pagar de una sola consulta, agrupados por idCuentaPagar. */
async function fetchLineasPorCuentaPagar(idsCuentaPagar: number[]): Promise<Map<number, any[]>> {
  const mapa = new Map<number, any[]>();
  if (!pool || idsCuentaPagar.length === 0) return mapa;
  const [rows] = await pool.query(
    "SELECT * FROM cuentas_pagar_lineas WHERE idCuentaPagar IN (?) ORDER BY idCuentaPagar ASC, id ASC",
    [idsCuentaPagar]
  );
  for (const row of rows as any[]) {
    if (!mapa.has(row.idCuentaPagar)) mapa.set(row.idCuentaPagar, []);
    mapa.get(row.idCuentaPagar)!.push({
      idServicio: row.idServicio,
      nombre: row.nombre,
      cantidad: row.cantidad,
      costoUnitario: row.costoUnitario
    });
  }
  return mapa;
}

/** Inserta en lote los renglones de una cuenta por pagar, dentro de la transacción que la crea. */
async function guardarLineasCuentaPagar(connection: any, idCuentaPagar: number, lineas: any[]): Promise<void> {
  if (!lineas || lineas.length === 0) return;
  const placeholders = lineas.map(() => "(?, ?, ?, ?, ?)").join(", ");
  const valores: any[] = [];
  for (const l of lineas) {
    valores.push(idCuentaPagar, l.idServicio, l.nombre, l.cantidad, l.costoUnitario);
  }
  await connection.query(
    `INSERT INTO cuentas_pagar_lineas (idCuentaPagar, idServicio, nombre, cantidad, costoUnitario)
     VALUES ${placeholders}`,
    valores
  );
}

// --- Cuentas por pagar: notas de crédito, abonos y la cuenta completa ---

// `fecha` sale con DATE_FORMAT para que la API devuelva 'YYYY-MM-DD' sin depender de la conversión del driver.
const SQL_NOTA_CREDITO_COLUMNAS = "id, idCompania, idCuentaPagar, claveComprobante, numeroComprobante, DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, montoTotal, ivaAcreditable, montoAplicado, saldoAFavor, creadaEn";

function notaCreditoDeFila(r: any): NotaCreditoProveedor {
  return {
    ...r,
    claveComprobante: String(r.claveComprobante).trim(),
    fecha: fechaYmd(r.fecha),
    montoTotal: Number(r.montoTotal),
    ivaAcreditable: Number(r.ivaAcreditable),
    montoAplicado: Number(r.montoAplicado),
    saldoAFavor: Number(r.saldoAFavor)
  };
}

/** Notas de crédito del proveedor agrupadas por cuenta por pagar. */
async function fetchNotasCreditoPorCuenta(idsCuentaPagar: number[]): Promise<Map<number, NotaCreditoProveedor[]>> {
  const mapa = new Map<number, NotaCreditoProveedor[]>();
  if (!pool || idsCuentaPagar.length === 0) return mapa;
  const [rows] = await pool.query(
    `SELECT ${SQL_NOTA_CREDITO_COLUMNAS} FROM cxp_notas_credito WHERE idCuentaPagar IN (?) ORDER BY fecha ASC, id ASC`,
    [idsCuentaPagar]
  );
  for (const row of rows as any[]) {
    if (!mapa.has(row.idCuentaPagar)) mapa.set(row.idCuentaPagar, []);
    mapa.get(row.idCuentaPagar)!.push(notaCreditoDeFila(row));
  }
  return mapa;
}

function pagoCxpDeFila(p: any): PagoCuentaPagar {
  return { ...p, fecha: fechaYmd(p.fecha), anulado: !!p.anulado };
}

function cuentaPagarDeFila(c: any): any {
  return {
    ...c,
    esServicio: !!c.esServicio,
    esBienCapital: !!c.esBienCapital,
    idCategoriaActivo: c.idCategoriaActivo ?? null,
    fechaInicioUso: c.fechaInicioUso ? String(c.fechaInicioUso).slice(0, 10) : null,
    fechaRegistro: fechaYmd(c.fechaRegistro),
    fechaVencimiento: fechaYmd(c.fechaVencimiento),
    claveComprobante: c.claveComprobante ? String(c.claveComprobante).trim() : null
  };
}

/** La cuenta por pagar con sus abonos (también los anulados), renglones y notas de crédito; null si no existe en la empresa. */
async function fetchCuentaPagarCompleta(idCompania: number, idCuentaPagar: number): Promise<CuentaPagar | null> {
  if (dbConnected && pool) {
    const [rows] = await pool.query("SELECT * FROM cuentas_pagar WHERE id = ? AND idCompania = ?", [idCuentaPagar, idCompania]);
    const cuenta = (rows as any[])[0];
    if (!cuenta) return null;
    const [pagos] = await pool.query("SELECT * FROM cxp_pagos WHERE idCuentaPagar = ? AND idCompania = ? ORDER BY fecha ASC, id ASC", [idCuentaPagar, idCompania]);
    const lineas = await fetchLineasPorCuentaPagar([idCuentaPagar]);
    const notas = await fetchNotasCreditoPorCuenta([idCuentaPagar]);
    return {
      ...cuentaPagarDeFila(cuenta),
      lineas: lineas.get(idCuentaPagar) || [],
      pagos: (pagos as any[]).map(pagoCxpDeFila),
      notasCredito: notas.get(idCuentaPagar) || []
    };
  }
  const cuenta = localCuentasPagar.find(c => c.id === idCuentaPagar && c.idCompania === idCompania);
  if (!cuenta) return null;
  return {
    ...cuenta,
    claveComprobante: cuenta.claveComprobante ?? null,
    lineas: cuenta.lineas || [],
    pagos: localCxpPagos.filter(p => p.idCuentaPagar === idCuentaPagar).map(p => ({ ...p, anulado: !!p.anulado })),
    notasCredito: localCxpNotasCredito.filter(n => n.idCuentaPagar === idCuentaPagar)
  };
}

// --- Reportes fiscales D-104 (IVA mensual) y D-101 (Renta anual) ---
// Funciones puras: reciben datos ya obtenidos (de MySQL o del fallback local) y calculan el
// reporte, para que GET /api/reportes/d104 y POST /api/reportes/d104/cerrar (que necesita
// recalcular para no confiar en lo que mande el cliente) compartan exactamente la misma lógica.

// (El cálculo de ambos reportes vive en server/reportesFiscales.ts.)

interface ReporteClientesSesiones {
  resumen: {
    pacientesNuevos: number;
    pacientesAtendidos: number;
    sesionesCompletadas: number;
    tasaAsistencia: number;
  };
  tendenciaMensual: Array<{ mes: string; pacientesNuevos: number; sesionesCompletadas: number }>;
  pacientes: Array<{ idPaciente: number; nombreCompleto: string; sesionesCompletadas: number; esNuevo: boolean }>;
}

function construirReporteClientesSesiones(
  desde: string,
  hasta: string,
  citas: Array<{ idPaciente: number; fechaHora: string; estadoCita: string }>,
  consultas: Array<{ idPaciente: number; fecha: string; estado?: string }>,
  pacientes: Array<{ id: number; nombreCompleto: string }>
): ReporteClientesSesiones {
  const enRango = (fecha: string) => {
    const dia = fecha.slice(0, 10);
    return dia >= desde && dia <= hasta;
  };

  // "Primer contacto" de cada paciente = la fecha más temprana entre su primera cita (de
  // cualquier estado, sin importar el rango) y su primera consulta registrada — cubre tanto
  // al paciente que se agenda normalmente como al que se le crea la consulta directo, sin
  // pasar por la agenda (que antes nunca contaba como "nuevo").
  const primerContactoPorPaciente = new Map<number, string>();
  const registrarPrimerContacto = (idPaciente: number, fecha: string) => {
    const actual = primerContactoPorPaciente.get(idPaciente);
    if (!actual || fecha < actual) primerContactoPorPaciente.set(idPaciente, fecha);
  };
  for (const c of citas) registrarPrimerContacto(c.idPaciente, c.fechaHora);
  for (const c of consultas) registrarPrimerContacto(c.idPaciente, c.fecha);

  const esNuevoEnRango = (idPaciente: number) => {
    const primera = primerContactoPorPaciente.get(idPaciente);
    return primera != null && enRango(primera);
  };

  const consultasCerradasEnRango = consultas.filter(c => c.estado === 'CERRADA' && enRango(c.fecha));
  const citasEnRango = citas.filter(c => enRango(c.fechaHora));

  const sesionesPorPaciente = new Map<number, number>();
  for (const c of consultasCerradasEnRango) {
    sesionesPorPaciente.set(c.idPaciente, (sesionesPorPaciente.get(c.idPaciente) || 0) + 1);
  }

  const completadas = citasEnRango.filter(c => c.estadoCita === 'COMPLETADA').length;
  const elegibles = citasEnRango.filter(c => c.estadoCita === 'COMPLETADA' || c.estadoCita === 'NO_ASISTIO' || c.estadoCita === 'CANCELADA').length;

  const meses: string[] = [];
  const cursor = new Date(desde + 'T00:00:00');
  cursor.setDate(1);
  const fin = new Date(hasta + 'T00:00:00');
  while (cursor <= fin) {
    meses.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`);
    cursor.setMonth(cursor.getMonth() + 1);
  }

  const tendenciaMensual = meses.map(mes => ({
    mes,
    pacientesNuevos: Array.from(primerContactoPorPaciente.values()).filter(f => f.slice(0, 7) === mes && enRango(f)).length,
    sesionesCompletadas: consultasCerradasEnRango.filter(c => c.fecha.slice(0, 7) === mes).length
  }));

  const pacientesDetalle = pacientes
    .map(p => ({
      idPaciente: p.id,
      nombreCompleto: p.nombreCompleto,
      sesionesCompletadas: sesionesPorPaciente.get(p.id) || 0,
      esNuevo: esNuevoEnRango(p.id)
    }))
    .filter(p => p.sesionesCompletadas > 0 || p.esNuevo)
    .sort((a, b) => b.sesionesCompletadas - a.sesionesCompletadas);

  return {
    resumen: {
      pacientesNuevos: pacientes.filter(p => esNuevoEnRango(p.id)).length,
      pacientesAtendidos: sesionesPorPaciente.size,
      sesionesCompletadas: consultasCerradasEnRango.length,
      tasaAsistencia: elegibles > 0 ? Math.round((completadas / elegibles) * 1000) / 10 : 0
    },
    tendenciaMensual,
    pacientes: pacientesDetalle
  };
}

// Ensure database setup starts asynchronously (startServer espera esta promesa solo para cargar
// los parámetros del sistema en cuanto la BD está lista; no la bloquea).
const baseDeDatosLista = setupDatabase();

async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  app.use(cabecerasSeguridad);
  // Confiar en X-Forwarded-For y X-Forwarded-Proto solo cuando la conexión viene de un proxy en red
  // local o privada, para que req.ip sea la IP real del cliente y req.protocol el del cliente. Un
  // cliente público no puede falsificarlo, porque su IP no es privada.
  app.set('trust proxy', ['loopback', 'linklocal', 'uniquelocal']);
  // Límite subido de 100kb (default de Express) a 10mb: el logo de empresa ahora se sube como
  // archivo y viaja como data URL base64 dentro del JSON de POST /api/companies (hasta 2MB
  // crudos ~= 2.7MB en base64, ver CompanySettings.tsx).
  app.use(express.json({ limit: '10mb' }));
  const PORT = Number(process.env.PORT);

  // --- Authentication ---
  // Every route below is protected by requireAuth unless explicitly marked "no auth" (the
  // /api/public/* booking routes, /api/db-status, /api/login and the company-registration
  // branch of POST /api/companies). Session lives in a signed, httpOnly cookie — see
  // server/auth.ts. Handlers read `getSession(req)` and scope data to `session.idCompania`
  // instead of trusting an idCompania the client put in the request body/query.

  async function fetchUserById(id: number): Promise<any | undefined> {
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT * FROM usuarios WHERE id_usuario = ?", [id]);
      return (rows as any[]).map(row => normalizeRow(row, 'id_usuario'))[0];
    }
    return localUsers.find(u => u.id === id);
  }

  /** Columna `identificacion` normalizada igual que normalizarIdentificacion (sin guiones ni espacios, mayúsculas). */
  const SQL_IDENTIFICACION_NORMALIZADA = "UPPER(REPLACE(REPLACE(identificacion, '-', ''), ' ', ''))";

  /** Modo sin BD: paciente de la empresa por identificación ya normalizada; prefiere el activo y el id menor. */
  function localPatientPorIdentificacion(idCompania: number, identificacionNormalizada: string): Patient | undefined {
    return localPatients
      .filter(p => p.idCompania === idCompania && normalizarIdentificacion(p.identificacion) === identificacionNormalizada)
      .sort((a, b) => (Number(b.activo !== false) - Number(a.activo !== false)) || a.id - b.id)[0];
  }

  /** Perfil de la empresa (Fisioterapia, Nutrición, Ambas, Spa, Legal), para textos que dependen de él. */
  async function perfilDeEmpresa(idCompania: number): Promise<string | undefined> {
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT perfilCompania FROM companias WHERE id_compania = ?", [idCompania]);
      return (rows as any[])[0]?.perfilCompania ?? undefined;
    }
    return localCompanies.find(c => c.id === idCompania)?.perfilCompania;
  }

  /** Términos de una fila de perfiles_compania; solo el perfil Legal los tiene (y completos), si no null. */
  function terminosDeFila(perfil: string, fila: any): Company["terminos"] {
    if (perfil !== "Legal" || !fila) return null;
    if (fila.terminoEmpresa == null || fila.terminoPersona == null || fila.terminoPersonas == null) return null;
    return { empresa: fila.terminoEmpresa, persona: fila.terminoPersona, personas: fila.terminoPersonas };
  }

  /**
   * Términos con que la interfaz nombra a la empresa y a sus clientes (perfiles_compania), solo para Legal.
   * Si la tabla o las columnas aún no existen (migración sin aplicar) o no hay fila, devuelve null: nunca
   * debe romper el login ni la carga de la empresa.
   */
  async function terminosDePerfil(perfil: string | null | undefined): Promise<Company["terminos"]> {
    if (!(dbConnected && pool) || perfil !== "Legal") return null;
    try {
      const [rows] = await pool.query("SELECT terminoEmpresa, terminoPersona, terminoPersonas FROM perfiles_compania WHERE perfil = ?", [perfil]);
      return terminosDeFila(perfil, (rows as any[])[0]);
    } catch {
      return null;
    }
  }

  // --- Especialidades (clínicas con varias, p. ej. perfil 'Ambas'). La lista vive en perfiles_compania.especialidades. ---
  const VIGENCIA_CACHE_ESPECIALIDADES_MS = 5 * 60 * 1000;
  const cacheEspecialidades = new Map<string, { lista: string[]; expira: number }>();
  let avisoEspecialidadesEmitido = false;

  /**
   * Especialidades que ofrece un perfil (valores de consultas.tipo). Si la columna aún no existe
   * (migración sin aplicar) o no hay BD devuelve [] y avisa una sola vez: el sistema funciona igual.
   */
  async function especialidadesDePerfil(perfil: string | null | undefined): Promise<string[]> {
    if (!(dbConnected && pool) || !perfil) return [];
    const guardada = cacheEspecialidades.get(perfil);
    if (guardada && guardada.expira > Date.now()) return guardada.lista;
    try {
      const [rows] = await pool.query("SELECT especialidades FROM perfiles_compania WHERE perfil = ?", [perfil]);
      const lista = parsearEspecialidades((rows as any[])[0]?.especialidades);
      cacheEspecialidades.set(perfil, { lista, expira: Date.now() + VIGENCIA_CACHE_ESPECIALIDADES_MS });
      return lista;
    } catch (err: any) {
      if (err?.code === "ER_BAD_FIELD_ERROR" || err?.code === "ER_NO_SUCH_TABLE") {
        if (!avisoEspecialidadesEmitido) {
          avisoEspecialidadesEmitido = true;
          console.warn("[Especialidades] Falta perfiles_compania.especialidades: aplique docs/sql/2026-12-07-especialidades.sql. Se trabaja sin especialidades.");
        }
        cacheEspecialidades.set(perfil, { lista: [], expira: Date.now() + VIGENCIA_CACHE_ESPECIALIDADES_MS });
      } else {
        console.error("[Especialidades] No se pudo leer la lista del perfil:", err?.message || err);
      }
      return [];
    }
  }

  // ¿Existe la columna? (para tolerar la migración de especialidades sin aplicar). Un sí se recuerda;
  // un no se vuelve a consultar al minuto, para que al aplicar la migración no haga falta reiniciar.
  const cacheColumnas = new Map<string, { existe: boolean; expira: number }>();
  async function columnaExiste(tabla: string, columna: string): Promise<boolean> {
    if (!(dbConnected && pool)) return false;
    const clave = `${tabla}.${columna}`;
    const guardada = cacheColumnas.get(clave);
    if (guardada && (guardada.existe || guardada.expira > Date.now())) return guardada.existe;
    try {
      const [rows] = await pool.query(
        "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1",
        [tabla, columna]
      );
      const existe = (rows as any[]).length > 0;
      cacheColumnas.set(clave, { existe, expira: Date.now() + 60_000 });
      return existe;
    } catch {
      return false;
    }
  }

  async function fetchCompanyById(id: number): Promise<Company | undefined> {
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT * FROM companias WHERE id_compania = ?", [id]);
      const company = (rows as any[]).map(row => normalizeRow(row, 'id_compania'))[0];
      if (company) {
        company.horarioAtencion = await fetchHorarioAtencionCompania(company.id);
        company.horarioDomicilio = await fetchHorarioDomicilioCompania(company.id);
        const terminos = await terminosDePerfil(company.perfilCompania);
        if (terminos) company.terminos = terminos; // solo Legal: los demás perfiles no llevan el campo
        company.especialidades = await especialidadesDePerfil(company.perfilCompania);
      }
      return company;
    }
    const local = localCompanies.find(c => c.id === id);
    if (local) local.especialidades = []; // sin BD no hay lista de especialidades
    return local;
  }

  /** Parámetros de agenda y reserva en línea de una empresa (por defecto donde la columna falte). */
  async function configReservaDeCompania(idCompania: number): Promise<ConfigReserva> {
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT * FROM companias WHERE id_compania = ?", [idCompania]);
      return configReservaDe((rows as any[])[0]);
    }
    return configReservaDe(localCompanies.find(c => c.id === idCompania));
  }

  /**
   * Empresa que atiende el público: debe existir, estar ACTIVA y no ser la empresa de plataforma.
   * Devuelve undefined en cualquier otro caso (las rutas públicas responden un 404 genérico).
   */
  async function clinicaPublicaActiva(idCompania: number): Promise<Company | undefined> {
    if (!Number.isInteger(idCompania) || idCompania < 1 || esCompaniaPlataforma(idCompania)) return undefined;
    const company = await fetchCompanyById(idCompania);
    return company && company.estadoSaas === "ACTIVA" ? company : undefined;
  }

  // Nombre del servicio de una cita (para el título del .ics); null si no tiene o no existe.
  async function nombreServicioDeCita(idServicio: number | null | undefined, idCompania: number): Promise<string | null> {
    if (!idServicio) return null;
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT nombre FROM servicios WHERE id_servicio = ? AND idCompania = ?", [idServicio, idCompania]);
      return (rows as any[])[0]?.nombre ?? null;
    }
    return localServicios.find(s => s.id === idServicio && s.idCompania === idCompania)?.nombre ?? null;
  }

  // ---------------------------------------------------------------------------
  // Autogestión de citas: historial de cambios, token de gestión y avisos por correo
  // (docs/sql/2026-12-11-reservas-autogestion.sql). Sin BD todo vive en memoria.
  // ---------------------------------------------------------------------------
  type ConsultaSql = { query: (sql: string, valores?: any[]) => Promise<any> };
  type OrigenCambioCita = "CLINICA" | "PACIENTE" | "SISTEMA";
  const localCitasHistorial: any[] = [];
  const MENSAJE_AUTOGESTION_NO_DISPONIBLE = "La gestión de citas en línea no está disponible por el momento. Comuníquese con la clínica.";

  /** true si la migración de autogestión está aplicada (sin BD siempre). Mientras no lo esté, el historial y el token se omiten. */
  async function autogestionLista(): Promise<boolean> {
    if (!(dbConnected && pool)) return true;
    return columnaExiste("citas", "tokenGestionHash");
  }

  /** La cita tal como se envía al navegador: sin el hash del token de gestión. */
  function citaParaApi<T extends Record<string, any>>(cita: T): Omit<T, "tokenGestionHash"> {
    const { tokenGestionHash: _oculto, ...resto } = cita;
    return resto;
  }

  /** Campos de autogestión que administra el servidor, para devolverlos al navegador tras guardar. */
  async function leerCamposAutogestion(db: ConsultaSql | null, idCita: number, idCompania: number): Promise<Record<string, any>> {
    let fila: any;
    if (dbConnected && pool) {
      const consulta: ConsultaSql = db ?? pool;
      const [rows] = await consulta.query(
        "SELECT reprogramaciones, idCitaOrigen, motivoCancelacion, canceladaPor, canceladaEn FROM citas WHERE id = ? AND idCompania = ?",
        [idCita, idCompania]
      );
      fila = (rows as any[])[0];
    } else {
      fila = localCitas.find(c => c.id === idCita && c.idCompania === idCompania);
    }
    if (!fila) return {};
    return {
      reprogramaciones: Number(fila.reprogramaciones) || 0,
      idCitaOrigen: fila.idCitaOrigen ?? null,
      motivoCancelacion: fila.motivoCancelacion ?? null,
      canceladaPor: fila.canceladaPor ?? null,
      canceladaEn: fila.canceladaEn ?? null
    };
  }

  /**
   * Registra en el historial lo que cambió al guardar una cita y actualiza sus campos de autogestión (contador de
   * reprogramaciones, datos de la cancelación, cita de origen). Dentro de la misma transacción que el guardado
   * cuando se pasa `conn`. Devuelve los campos de autogestión vigentes ({} si la migración no está aplicada).
   */
  async function registrarCambioCita(p: {
    conn: ConsultaSql | null;
    idCompania: number;
    idCita: number;
    anterior: { estadoCita: string; fechaHora: string; idUsuarioNutricionista: number } | null;
    nuevo: { estadoCita: string; fechaHora: string; idUsuarioNutricionista: number };
    origen: OrigenCambioCita;
    idUsuarioActor?: number | null;
    /** Cita cancelada / no asistida de la que nace esta cita (reprogramación desde cancelada). */
    idCitaOrigen?: number | null;
    motivoCancelacion?: string | null;
    detalle?: string | null;
  }): Promise<Record<string, any>> {
    if (!(await autogestionLista())) return {};
    const { conn, idCompania, idCita, anterior, nuevo, origen } = p;
    const decision = accionHistorialDeCambio({ anterior, nuevo, desdeCancelada: !!p.idCitaOrigen });
    const cancelando = nuevo.estadoCita === "CANCELADA" && anterior?.estadoCita !== "CANCELADA";
    const reabriendo = anterior?.estadoCita === "CANCELADA" && nuevo.estadoCita !== "CANCELADA";
    const canceladaPor = origen === "PACIENTE" ? "PACIENTE" : "CLINICA";
    const motivo = p.motivoCancelacion ?? null;
    const detalle = (p.detalle ?? (cancelando ? motivo : p.idCitaOrigen ? `Reprogramada desde la cita n.º ${p.idCitaOrigen}.` : null))?.slice(0, 500) ?? null;

    if (dbConnected && pool) {
      const db: ConsultaSql = conn ?? pool;
      const sets: string[] = [];
      const valores: any[] = [];
      if (decision.cuentaReprogramacion) sets.push("reprogramaciones = reprogramaciones + 1");
      if (p.idCitaOrigen) { sets.push("idCitaOrigen = ?"); valores.push(p.idCitaOrigen); }
      if (cancelando) { sets.push("canceladaPor = ?", "canceladaEn = NOW()", "motivoCancelacion = ?"); valores.push(canceladaPor, motivo); }
      else if (reabriendo) sets.push("canceladaPor = NULL", "canceladaEn = NULL", "motivoCancelacion = NULL");
      if (sets.length > 0) await db.query(`UPDATE citas SET ${sets.join(", ")} WHERE id = ? AND idCompania = ?`, [...valores, idCita, idCompania]);
      if (decision.accion) {
        await db.query(
          "INSERT INTO citas_historial (idCompania, idCita, accion, estadoAnterior, estadoNuevo, fechaHoraAnterior, fechaHoraNueva, idProfesionalAnterior, idProfesionalNuevo, origen, idUsuarioActor, detalle) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          [idCompania, idCita, decision.accion, anterior?.estadoCita ?? null, nuevo.estadoCita, anterior ? String(anterior.fechaHora).slice(0, 16) : null, nuevo.fechaHora,
           anterior?.idUsuarioNutricionista ?? null, nuevo.idUsuarioNutricionista, origen, p.idUsuarioActor ?? null, detalle]
        );
      }
    } else {
      const guardada: any = localCitas.find(c => c.id === idCita && c.idCompania === idCompania);
      if (guardada) {
        if (decision.cuentaReprogramacion) guardada.reprogramaciones = (Number(guardada.reprogramaciones) || 0) + 1;
        if (p.idCitaOrigen) guardada.idCitaOrigen = p.idCitaOrigen;
        if (cancelando) { guardada.canceladaPor = canceladaPor; guardada.canceladaEn = new Date().toISOString(); guardada.motivoCancelacion = motivo; }
        else if (reabriendo) { guardada.canceladaPor = null; guardada.canceladaEn = null; guardada.motivoCancelacion = null; }
      }
      if (decision.accion) {
        localCitasHistorial.push({
          id: Math.max(0, ...localCitasHistorial.map(h => h.id)) + 1, idCompania, idCita, accion: decision.accion,
          estadoAnterior: anterior?.estadoCita ?? null, estadoNuevo: nuevo.estadoCita,
          fechaHoraAnterior: anterior ? String(anterior.fechaHora).slice(0, 16) : null, fechaHoraNueva: nuevo.fechaHora,
          idProfesionalAnterior: anterior?.idUsuarioNutricionista ?? null, idProfesionalNuevo: nuevo.idUsuarioNutricionista,
          origen, idUsuarioActor: p.idUsuarioActor ?? null, detalle, creadoEn: new Date().toISOString()
        });
      }
    }
    return leerCamposAutogestion(conn, idCita, idCompania);
  }

  /** Historial de una cita (más reciente primero); [] si la migración no está aplicada. */
  async function leerHistorialCita(idCita: number, idCompania: number): Promise<any[]> {
    if (!(await autogestionLista())) return [];
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT * FROM citas_historial WHERE idCita = ? AND idCompania = ? ORDER BY id DESC", [idCita, idCompania]);
      return rows as any[];
    }
    return localCitasHistorial.filter(h => h.idCita === idCita && h.idCompania === idCompania).sort((a, b) => b.id - a.id);
  }

  /**
   * Fecha y hora previas de la última reprogramación de la cita, para la comparación Antes / Ahora del correo.
   * Solo se usa si esa reprogramación dejó la cita en su fecha actual (si no, el aviso no es por un cambio de fecha).
   */
  async function fechaAnteriorDeCita(cita: { id: number; idCompania: number; fechaHora: string }): Promise<string | null> {
    const historial = await leerHistorialCita(cita.id, cita.idCompania);
    const ultima = historial.find(h => h.accion === "REPROGRAMADA");
    if (!ultima || String(ultima.fechaHoraNueva).slice(0, 16) !== String(cita.fechaHora).slice(0, 16)) return null;
    return ultima.fechaHoraAnterior ? String(ultima.fechaHoraAnterior).slice(0, 16) : null;
  }

  /**
   * Comprueba que la cita de origen (con su fila bloqueada en MySQL) sigue cancelada / no asistida y aún no originó
   * otra cita. Lanza CitaError 409 si no.
   */
  async function verificarCitaOrigenReprogramable(db: ConsultaSql | null, idCitaOrigen: number, idCompania: number): Promise<void> {
    let origen: any;
    let derivada: any;
    if (dbConnected && pool && db) {
      const [oRows] = await db.query("SELECT id, estadoCita FROM citas WHERE id = ? AND idCompania = ? FOR UPDATE", [idCitaOrigen, idCompania]);
      origen = (oRows as any[])[0];
      const [dRows] = await db.query("SELECT id FROM citas WHERE idCitaOrigen = ? AND idCompania = ? LIMIT 1", [idCitaOrigen, idCompania]);
      derivada = (dRows as any[])[0];
    } else {
      origen = localCitas.find(c => c.id === idCitaOrigen && c.idCompania === idCompania);
      derivada = localCitas.find(c => (c as any).idCitaOrigen === idCitaOrigen && c.idCompania === idCompania);
    }
    if (!origen || (origen.estadoCita !== "CANCELADA" && origen.estadoCita !== "NO_ASISTIO")) {
      throw new CitaError(409, "La cita original ya no está cancelada ni marcada como no asistida.");
    }
    if (derivada) throw new CitaError(409, "Esta cita ya fue reprogramada: solo puede originar una cita nueva.");
  }

  /**
   * Genera (o rota) el token de gestión de una cita y devuelve el token en claro: es la única vez que existe, en la
   * base solo queda su hash. null si la migración no está aplicada o la cita no existe en la empresa.
   */
  async function rotarTokenGestion(idCita: number, idCompania: number, conn: ConsultaSql | null = null): Promise<string | null> {
    if (!(await autogestionLista())) return null;
    const token = generarTokenGestion();
    const hash = hashTokenGestion(token);
    if (dbConnected && pool) {
      const db: ConsultaSql = conn ?? pool;
      const [r] = await db.query("UPDATE citas SET tokenGestionHash = ? WHERE id = ? AND idCompania = ?", [hash, idCita, idCompania]);
      if (!(Number((r as any).affectedRows) > 0)) return null;
    } else {
      const c: any = localCitas.find(x => x.id === idCita && x.idCompania === idCompania);
      if (!c) return null;
      c.tokenGestionHash = hash;
    }
    return token;
  }

  /**
   * Enlace absoluto de gestión para los correos, a partir del parámetro del sistema `url_publica_app`. Nunca se arma con
   * la cabecera Host de la petición (la controla quien la envía): si el parámetro falta, el correo sale sin enlace.
   */
  async function enlaceGestionParaCorreo(token: string | null): Promise<string | null> {
    if (!token) return null;
    return enlaceGestionAbsoluto(await parametro("url_publica_app"), token);
  }

  /**
   * Rota el token de la cita y devuelve su enlace absoluto para un correo. Solo rota si hay URL pública configurada:
   * sin ella el correo no puede llevar el enlace y rotar solo invalidaría el que el paciente ya tiene.
   */
  async function nuevoEnlaceGestionParaCorreo(idCita: number, idCompania: number): Promise<string | null> {
    const urlPublica = await parametro("url_publica_app");
    if (!enlaceGestionAbsoluto(urlPublica, "0".repeat(64))) return null;
    const token = await rotarTokenGestion(idCita, idCompania);
    return token ? enlaceGestionAbsoluto(urlPublica, token) : null;
  }

  /** Cita de un token de gestión (búsqueda por hash), o undefined. El token debe haberse validado con esTokenGestionValido. */
  async function citaPorTokenGestion(token: string): Promise<any | undefined> {
    const hash = hashTokenGestion(token);
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT * FROM citas WHERE tokenGestionHash = ? LIMIT 1", [hash]);
      return (rows as any[]).map(row => normalizeRow(row, "id"))[0];
    }
    return localCitas.find(c => (c as any).tokenGestionHash === hash);
  }

  /** Cita nueva que nació de reprogramar la cancelada `idCita` (una cancelada solo origina una). */
  async function citaDerivadaDe(idCita: number, idCompania: number): Promise<any | undefined> {
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT id, estadoCita, fechaHora FROM citas WHERE idCitaOrigen = ? AND idCompania = ? LIMIT 1", [idCita, idCompania]);
      return (rows as any[])[0];
    }
    return localCitas.find(c => (c as any).idCitaOrigen === idCita && c.idCompania === idCompania);
  }

  /**
   * Avisos por correo de una cita al paciente y al profesional. Best-effort: un fallo de correo (o SMTP inactivo) no
   * debe deshacer lo ya guardado, así que los errores solo se registran en consola y nunca se lanzan.
   */
  async function enviarCorreosCita(p: {
    company: Company;
    paciente: Patient;
    profesional: any;
    cita: Cita;
    tipoNotif: "CONFIRMACION" | "CANCELACION" | "MODIFICACION";
    /** Aviso al profesional (null = no se le avisa). */
    eventoProfesional: "NUEVA" | "CANCELADA" | "REPROGRAMADA" | null;
    fechaAnterior?: string | null;
    enlaceGestion?: string | null;
    motivoCancelacion?: string | null;
    /** true = solo se avisa al profesional (no se escribe al paciente). */
    soloProfesional?: boolean;
  }): Promise<void> {
    try {
      const { company, paciente, profesional, cita, tipoNotif } = p;
      let smtpConfig: CompaniaSmtpConfig | undefined;
      if (dbConnected && pool) {
        const [smtpRows] = await pool.query("SELECT * FROM compania_smtp_config WHERE idCompania = ?", [company.id]);
        const smtpRow = (smtpRows as any[])[0];
        smtpConfig = smtpRow ? { ...smtpRow, activo: !!smtpRow.activo } : undefined;
      } else {
        smtpConfig = localSmtpConfigs.find(s => s.idCompania === company.id);
      }
      if (!smtpConfig || !smtpConfig.activo) return;

      const servicio = await nombreServicioDeCita(cita.idServicio, company.id);
      const registrarLog = async (destinatario: string, asunto: string, cuerpo: string) => {
        const enviadoEn = new Date().toISOString();
        if (dbConnected && pool) {
          await pool.query(
            "INSERT INTO notification_logs (idCompania, idCita, tipo, destinatario, asunto, cuerpo, enviadoEn) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [company.id, cita.id, tipoNotif, destinatario, asunto, cuerpo, enviadoEn]
          );
        } else {
          localLogs.push({
            id: Math.max(0, ...localLogs.map((item: any) => item.id), 0) + 1, idCompania: company.id, idCita: cita.id, tipo: tipoNotif,
            destinatario, asunto, cuerpo, enviadoEn
          } as any);
        }
      };

      // Al correo REGISTRADO del paciente (nunca a uno escrito en un formulario público).
      const correoPaciente = p.soloProfesional ? "" : String(paciente.correoElectronico ?? "").trim();
      if (correoPaciente) {
        try {
          const correo = renderCitaEmail({ company, patient: paciente, cita, tipoNotif, servicio, profesional: profesional?.nombre, fechaAnterior: p.fechaAnterior, enlaceGestion: p.enlaceGestion });
          const adjuntos: AdjuntoEmail[] = [];
          try {
            adjuntos.push(adjuntoIcsParaPaciente(cita, { nombreClinica: company.nombreComercial, servicio, cancelar: tipoNotif === "CANCELACION" }));
          } catch (err) {
            console.error("No se pudo generar el .ics de la cita:", err);
          }
          await sendMail(smtpConfig, { to: correoPaciente, subject: correo.subject, html: correo.html, text: correo.text, attachments: adjuntos });
          await registrarLog(correoPaciente, correo.subject, correo.text);
        } catch (err) {
          console.error("Error enviando el correo de la cita al paciente:", err);
        }
      }
      if (p.eventoProfesional && profesional?.correo) {
        try {
          const correo = renderCitaEmailProfesional({ company, professional: profesional, patient: paciente, cita, servicio, evento: p.eventoProfesional, fechaAnterior: p.fechaAnterior, motivoCancelacion: p.motivoCancelacion });
          await sendMail(smtpConfig, { to: profesional.correo, subject: correo.subject, html: correo.html, text: correo.text });
          await registrarLog(profesional.correo, correo.subject, correo.text);
        } catch (err) {
          console.error("Error enviando el aviso de la cita al profesional:", err);
        }
      }
    } catch (err) {
      console.error("Error preparando los correos de la cita:", err);
    }
  }

  // El rol viaja en el token firmado (TTL 7 días), así que un usuario desactivado o con el rol
  // cambiado conservaría sus permisos. Por eso se consulta el usuario vigente en la base, con una
  // caché de 60 s por userId (se invalida al guardar el usuario en POST /api/users).
  const cacheUsuariosVigentes = crearCacheUsuarios(60_000);

  // Módulos efectivos de un usuario (rol de la empresa ∩ rol base), siempre como lista: es lo que viaja en el login y en
  // GET /api/me. Sin base de datos no hay roles propios: rigen los módulos por omisión del rol base.
  // Si falla la consulta (distinto de "tablas sin migrar") el error se propaga: nunca se asume "sin restricción".
  async function modulosEfectivosDeUsuario(u: { rol: string; idCompania: number; idRol?: unknown }): Promise<ModuloId[]> {
    if (!(dbConnected && pool)) return modulosEfectivos(u.rol, null);
    const idRol = u.idRol == null ? null : Number(u.idRol);
    const guardados = await cargarModulosDeUsuario(pool, { idCompania: Number(u.idCompania), rol: u.rol, idRol });
    return modulosEfectivos(u.rol, guardados);
  }

  async function cargarUsuarioVigente(id: number): Promise<UsuarioVigenteConModulos | null> {
    const enCache = cacheUsuariosVigentes.get(id) as UsuarioVigenteConModulos | null | undefined;
    if (enCache !== undefined) return enCache;
    let vigente: UsuarioVigenteConModulos | null = null;
    if (dbConnected && pool) {
      // SELECT * a propósito: si la columna debeCambiarContrasena aún no existe (SQL sin aplicar),
      // la sesión no se cae con 503 y el valor se toma como false.
      const [rows] = await pool.query("SELECT * FROM usuarios WHERE id_usuario = ?", [id]);
      const r = (rows as any[])[0];
      if (r) {
        const idRol = r.idRol == null ? null : Number(r.idRol);
        vigente = { id: r.id_usuario, rol: r.rol, idCompania: r.idCompania, activo: !!r.activo, sesionVersion: Number(r.sesionVersion) || 0, debeCambiarContrasena: !!Number(r.debeCambiarContrasena ?? 0), idRol, modulos: null };
        // null = sin restricción (Administrador, o conserva todos los módulos de su rol base): la capa se omite.
        if (vigente.activo) {
          const efectivos = await modulosEfectivosDeUsuario({ rol: r.rol, idCompania: r.idCompania, idRol });
          vigente.modulos = requiereFiltroModulos(r.rol, efectivos) ? efectivos : null;
        }
      }
    } else {
      const u = localUsers.find(x => x.id === id);
      if (u) vigente = { id: u.id, rol: u.rol as UsuarioVigente["rol"], idCompania: u.idCompania, activo: u.activo !== false, sesionVersion: Number((u as any).sesionVersion) || 0, debeCambiarContrasena: !!Number((u as any).debeCambiarContrasena ?? 0), idRol: null, modulos: null };
    }
    cacheUsuariosVigentes.set(id, vigente);
    return vigente;
  }

  // Resuelve la sesión una sola vez por petición /api: token válido + usuario vigente en la base.
  // getSession() devuelve el resultado (rol e idCompania de la BASE, no del token).
  app.use("/api", async (req, res, next) => {
    // Mantiene al día el id de la empresa de plataforma (parametros_sistema, caché de 60 s) antes
    // de cualquier isSaasAdmin()/esCompaniaPlataforma() de la petición. No lanza errores.
    await leerParametrosSistema();
    const token = readCookie(req.headers.cookie, "cc_session");
    const payload = token ? verifySessionToken(token) : null;
    (req as any).sesionResuelta = true;
    (req as any).session = null;
    if (!payload) return next();
    try {
      const vigente = await cargarUsuarioVigente(payload.userId);
      const sesion = sesionDesdeUsuario(vigente, payload.sv);
      if (!sesion) {
        // Usuario inexistente, desactivado o con la contraseña cambiada después de emitir este
        // token (otra versión de sesión): se limpia la cookie, igual que el logout.
        (req as any).sesionRevocada = true;
        return next();
      }
      (req as any).session = sesion as SessionPayload;
      // Módulos a los que entra el usuario (null = sin restricción); los aplica el filtro por módulo de más abajo.
      (req as any).modulosSesion = vigente?.modulos ?? null;
      // Contraseña temporal pendiente de cambio: solo la lista blanca (cambiar la clave, salir, etc.).
      if (vigente?.debeCambiarContrasena && !rutaPermitidaConCambioPendiente(req.method, req.baseUrl + req.path)) {
        return res.status(403).json({
          error: "Debe cambiar su contraseña temporal antes de continuar.",
          codigo: "CAMBIO_CONTRASENA_REQUERIDO"
        });
      }
      next();
    } catch (err) {
      console.error("[Auth] No se pudo validar el usuario vigente:", err);
      res.status(503).json({ error: "No se pudo validar la sesión. Intente de nuevo." });
    }
  });

  function getSession(req: express.Request): SessionPayload | null {
    if ((req as any).sesionResuelta) return ((req as any).session as SessionPayload | null) ?? null;
    const token = readCookie(req.headers.cookie, "cc_session");
    if (!token) return null;
    return verifySessionToken(token);
  }

  function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
    const session = getSession(req);
    if (!session) {
      if ((req as any).sesionRevocada) res.setHeader("Set-Cookie", serializeSessionCookie("", 0));
      return res.status(401).json({ error: "No autenticado. Inicie sesión de nuevo." });
    }
    (req as any).session = session as SessionPayload;
    next();
  }

  function requireSaasAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
    const session = (req as any).session as SessionPayload | undefined;
    if (!isSaasAdmin(session)) {
      return res.status(403).json({ error: "No autorizado." });
    }
    next();
  }

  // Roles que un usuario puede tener (lista blanca para validar el body de POST /api/users).
  const ROLES_USUARIO = ["Administrador", "Profesional", "Contador"];

  // --- Rol 'Contador': acceso de solo lectura a lo financiero, SIN datos clínicos ---
  // Lista blanca (todo lo que no esté aquí responde 403). Se aplica a cualquier petición con
  // sesión de Contador, antes de llegar a las rutas. Rutas reales de server.ts permitidas:
  //   GET  /api/me, /api/db-status, /api/companies (ya filtra por la empresa de la sesión),
  //        /api/servicios, /api/facturas, /api/cxc, /api/cxp, /api/proveedores,
  //        /api/reportes/{clientes-sesiones,d104,d101,cierres}, /api/parametros-renta,
  //        /api/hacienda-config/:idCompania (solo banderas, nunca llave ni PIN),
  //        /api/facturas-correo y /api/facturas-correo/:id/xml,
  //        /api/hacienda/{cabys,cabys/sugeridos,tipo-cambio,comprobantes} y
  //        /api/hacienda/{contribuyente,exoneracion,comprobantes}/:valor (consultas fiscales)
  //   POST /api/logout, /api/facturas/:id/reenviar-correo,
  //        /api/users (solo para Mi perfil: el handler limita a no administradores a editarse a
  //        sí mismos sin cambiar rol/empresa/estado, y nunca pueden crear usuarios)
  //   Públicas sin sesión (cualquier método): /api/login, /api/forgot-password, /api/public/*
  // Quedan bloqueados, entre otros: pacientes, consultas, casos/expedientes, citas, calendario,
  // dietas, plantillas, notificaciones, usuarios (GET), SMTP, IMAP config, hacienda firmar y
  // config POST, crear/anular facturas, notas de crédito/débito, pagos CxC/CxP y cierres.
  // La lista blanca vive en server/accesoContador.ts. Express enruta sin distinguir mayúsculas y
  // minúsculas, así que la ruta se normaliza (minúsculas, sin barra final, decodificada si trae %)
  // antes de compararla: si no, GET /API/patients se saltaría el filtro y llegaría al handler.
  // El rol sale de la base (ver resolución de sesión arriba), no del token.
  app.use((req, res, next) => {
    const session = getSession(req);
    if (!session || session.rol !== "Contador") return next();
    const decision = decidirAccesoContador(req.method, req.path);
    if (decision === "invalida") {
      return res.status(400).json({ error: "Ruta no válida." });
    }
    if (decision === "prohibido") {
      return res.status(403).json({ error: "Su rol (Contador) no tiene acceso a esta sección." });
    }
    next();
  });

  // --- Acceso por módulo (roles de la empresa) ---
  // Capa EXTRA que solo restringe: cada regla por rol de arriba y de los handlers sigue decidiendo qué se puede
  // hacer dentro de un módulo. Aquí solo se niega entrar a módulos que el rol de la empresa no incluye. Se omite
  // (modulosSesion = null) para el Administrador, el SaaS admin y quien conserva todos los módulos de su rol base.
  // Toda ruta /api debe estar en server/permisosModulos.ts; una que falte se NIEGA a un usuario restringido.
  app.use((req, res, next) => {
    const session = getSession(req);
    const modulos = (req as any).modulosSesion as ModuloId[] | null | undefined;
    if (!session || !modulos || session.rol === "Administrador" || isSaasAdmin(session)) return next();
    const decision = decidirAccesoModulo(req.method, req.path, modulos);
    if (decision === "invalida") return res.status(400).json({ error: "Ruta no válida." });
    if (decision === "prohibido") {
      return res.status(403).json({ error: "Su rol no tiene acceso a esta sección.", codigo: "MODULO_NO_PERMITIDO" });
    }
    next();
  });
  function sessionOf(req: express.Request): SessionPayload {
    return (req as any).session as SessionPayload;
  }

  function canAccessCompany(session: SessionPayload, idCompania: number): boolean {
    return isSaasAdmin(session) || session.idCompania === idCompania;
  }

  // `activo` llega como boolean (modo local) o como 0/1 (MySQL): `=== false` solo cubría el primero.
  function usuarioInactivo(u: any): boolean {
    return u.activo === false || Number(u.activo) === 0;
  }

  // Los hashes de contraseña nunca deben llegar al navegador, ni siquiera los de otro
  // colaborador de la misma empresa (bcrypt es lento, no infranqueable).
  function sanitizeUser(u: any): any {
    if (!u) return u;
    // El calendarioToken es una credencial (suscripción ICS): solo lo ve su dueño en /api/mi-calendario.
    const { contrasena, calendarioToken, ...safeUser } = u;
    // TINYINT en MySQL: el navegador recibe siempre un booleano (false si la columna no existe).
    safeUser.debeCambiarContrasena = !!Number(safeUser.debeCambiarContrasena ?? 0);
    // Rol propio de la empresa (null = el rol base tal cual; también si la columna aún no existe).
    safeUser.idRol = safeUser.idRol == null ? null : Number(safeUser.idRol);
    return safeUser;
  }

  // Banderas para el navegador (login y GET /api/me): el id de la empresa de plataforma no se
  // calcula en el cliente, sale de parametros_sistema aquí en el servidor.
  function banderasPlataforma(u: Pick<SessionPayload, "idCompania" | "rol">): { esSaasAdmin: boolean; esCompaniaPlataforma: boolean } {
    return {
      esSaasAdmin: isSaasAdmin({ userId: 0, idCompania: Number(u.idCompania), rol: u.rol }),
      esCompaniaPlataforma: esCompaniaPlataforma(u.idCompania)
    };
  }

  app.post("/api/login", async (req, res) => {
    try {
      const usuario = String(req.body?.usuario || "").trim().toLowerCase();
      const password = String(req.body?.password || "");
      if (!usuario || !password) {
        return res.status(400).json({ error: "Usuario y contraseña son requeridos." });
      }

      // En producción sin BD no se autentica contra los usuarios de demostración locales.
      if (!(dbConnected && pool) && process.env.NODE_ENV === "production") {
        return res.status(503).json({ error: "El servicio no está disponible en este momento. Intente de nuevo en unos minutos." });
      }

      let user: any;
      if (dbConnected && pool) {
        const [rows] = await pool.query(
          "SELECT * FROM usuarios WHERE LOWER(usuario) = ? OR LOWER(correo) = ?",
          [usuario, usuario]
        );
        user = (rows as any[]).map(row => normalizeRow(row, 'id_usuario'))[0];
      } else {
        user = localUsers.find(u => u.usuario.trim().toLowerCase() === usuario);
      }

      // Tolera espacios accidentales al pegar la clave (iPad): tal cual o recortada.
      const passwordCoincidente = user ? passwordMatchesTolerante(user.contrasena, password, !!Number(user.debeCambiarContrasena ?? 0)) : null;
      if (!user || passwordCoincidente === null) {
        return res.status(401).json({ error: "Usuario o contraseña incorrectos." });
      }
      if (usuarioInactivo(user)) {
        return res.status(403).json({ error: "Su usuario está bloqueado. Puede solicitar el desbloqueo a su administrador.", codigo: "USUARIO_BLOQUEADO" });
      }

      const company = await fetchCompanyById(user.idCompania);
      if (company?.estadoSaas === "PENDIENTE") {
        return res.status(403).json({ error: "Esta cuenta está pendiente de aprobación. Un administrador se pondrá en contacto pronto." });
      }
      if (company?.estadoSaas === "SUSPENDIDA") {
        return res.status(403).json({ error: "Esta cuenta se encuentra suspendida. Contacte al administrador de la plataforma." });
      }

      // Migración oportunista: las contraseñas de datos de prueba antiguos quedan en texto
      // plano hasta el primer login exitoso, momento en el que se reemplazan por un hash bcrypt.
      if (!isBcryptHash(user.contrasena)) {
        const upgraded = hashPassword(passwordCoincidente); // la variante que coincidió, no la que trae espacios
        if (dbConnected && pool) {
          await pool.query("UPDATE usuarios SET contrasena = ? WHERE id_usuario = ?", [upgraded, user.id]);
        } else {
          localUsers = localUsers.map(u => u.id === user.id ? { ...u, contrasena: upgraded } : u);
        }
        user.contrasena = upgraded;
      }

      const token = createSessionToken({ userId: user.id, idCompania: user.idCompania, rol: user.rol, sv: Number(user.sesionVersion) || 0 });
      res.setHeader("Set-Cookie", serializeSessionCookie(token, SESSION_MAX_AGE_SECONDS));

      res.json({ user: sanitizeUser(user), company, ...banderasPlataforma(user), modulos: await modulosEfectivosDeUsuario(user) });
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/logout", (req, res) => {
    res.setHeader("Set-Cookie", serializeSessionCookie("", 0));
    res.json({ success: true });
  });

  // --- Utilidades de "olvidé mi contraseña" (límite de frecuencia en memoria y enmascarado) ---
  const FORGOT_USUARIO_VENTANA_MS = 5 * 60 * 1000;   // 1 envío por usuario cada 5 minutos
  const FORGOT_IP_VENTANA_MS = 15 * 60 * 1000;       // 10 solicitudes por IP cada 15 minutos
  const FORGOT_IP_MAX = 10;
  const forgotUsuarioUltimoEnvio = new Map<number | string, number>();
  const forgotIpSolicitudes = new Map<string, number[]>();

  // Elimina entradas vencidas para que los Map no crezcan indefinidamente.
  function limpiarForgotPassword(ahora: number) {
    for (const [id, t] of forgotUsuarioUltimoEnvio) {
      if (ahora - t >= FORGOT_USUARIO_VENTANA_MS) forgotUsuarioUltimoEnvio.delete(id);
    }
    for (const [ip, marcas] of forgotIpSolicitudes) {
      const vigentes = marcas.filter(t => ahora - t < FORGOT_IP_VENTANA_MS);
      if (vigentes.length === 0) forgotIpSolicitudes.delete(ip);
      else forgotIpSolicitudes.set(ip, vigentes);
    }
  }

  // Registra la solicitud de la IP y devuelve true si ya superó el máximo de la ventana.
  function forgotPasswordIpLimitada(ip: string): boolean {
    const ahora = Date.now();
    limpiarForgotPassword(ahora);
    const marcas = forgotIpSolicitudes.get(ip) || [];
    if (marcas.length >= FORGOT_IP_MAX) return true;
    marcas.push(ahora);
    forgotIpSolicitudes.set(ip, marcas);
    return false;
  }

  // Devuelve true si a este usuario ya se le envió una clave hace menos de 5 minutos; si no,
  // reserva el cupo (así dos solicitudes simultáneas no envían dos correos).
  function forgotPasswordUsuarioLimitado(idUsuario: number | string): boolean {
    const ahora = Date.now();
    const ultimo = forgotUsuarioUltimoEnvio.get(idUsuario);
    if (ultimo !== undefined && ahora - ultimo < FORGOT_USUARIO_VENTANA_MS) return true;
    forgotUsuarioUltimoEnvio.set(idUsuario, ahora);
    return false;
  }

  // Enmascara un correo para los registros: el***@gmail.com
  function enmascararCorreo(correo: string): string {
    const [local, dominio] = String(correo).split("@");
    if (!dominio) return "***";
    return `${local.slice(0, 2)}***@${dominio}`;
  }

  // Configuración SMTP de la empresa de plataforma (con la que salen los correos del sistema).
  async function smtpPlataforma(): Promise<CompaniaSmtpConfig | undefined> {
    const idPlataforma = idCompaniaPlataforma();
    if (dbConnected && pool) {
      const [smtpRows] = await pool.query("SELECT * FROM compania_smtp_config WHERE idCompania = ?", [idPlataforma]);
      const smtpRow = (smtpRows as any[])[0];
      return smtpRow ? { ...smtpRow, activo: !!smtpRow.activo } : undefined;
    }
    return localSmtpConfigs.find(s => s.idCompania === idPlataforma);
  }

  // Identificador (usuario o correo) truncado para los registros.
  function truncarIdentificador(identificador: string): string {
    return identificador.includes("@")
      ? enmascararCorreo(identificador)
      : `${identificador.slice(0, 3)}${identificador.length > 3 ? "***" : ""}`;
  }

  // Guarda una contraseña TEMPORAL y la envía por correo de forma atómica. Con BD: transacción
  // UPDATE (clave + sesionVersion + debeCambiarContrasena = 1) -> bitácora opcional -> envío ->
  // commit SOLO si el SMTP lo aceptó, así nunca sale un correo con una clave que no se guardó ni
  // se guarda una que no se envió. Sin BD: se envía y luego se actualiza localUsers.
  // Resultado: ok, "conflicto" (el usuario ya no cumple la condición del UPDATE) o "envio" (falló el
  // envío; nada se modificó). Cualquier otro error (BD) se propaga.
  interface ResultadoContrasenaTemporal<T> {
    motivo: "ok" | "conflicto" | "envio";
    envio?: T;
    error?: any;
  }

  async function guardarContrasenaTemporalYEnviar<T>(opts: {
    idUsuario: number;
    hash: string;
    /** Si se indica, el UPDATE exige que el usuario siga activo y en esa empresa. */
    activoEnCompania?: number;
    /** Se ejecuta dentro de la transacción, antes del envío (solo con BD). */
    bitacora?: (connection: mysql.PoolConnection) => Promise<void>;
    enviar: () => Promise<T>;
  }): Promise<ResultadoContrasenaTemporal<T>> {
    const { idUsuario, hash, activoEnCompania, bitacora, enviar } = opts;
    if (dbConnected && pool) {
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        const filtro = activoEnCompania !== undefined ? " AND idCompania = ? AND activo = 1" : "";
        const params = activoEnCompania !== undefined ? [hash, idUsuario, activoEnCompania] : [hash, idUsuario];
        const [resultado] = await connection.query(
          `UPDATE usuarios SET contrasena = ?, sesionVersion = sesionVersion + 1, debeCambiarContrasena = 1 WHERE id_usuario = ?${filtro}`,
          params
        );
        if (Number((resultado as any).affectedRows) !== 1) {
          await connection.rollback();
          return { motivo: "conflicto" };
        }
        if (bitacora) await bitacora(connection);
        let envio: T;
        try {
          envio = await enviar();
        } catch (err: any) {
          await connection.rollback();
          return { motivo: "envio", error: err };
        }
        await connection.commit();
        return { motivo: "ok", envio };
      } catch (err) {
        try { await connection.rollback(); } catch { /* la conexión ya pudo cerrarse */ }
        throw err;
      } finally {
        connection.release();
      }
    }
    let envio: T;
    try {
      envio = await enviar();
    } catch (err: any) {
      return { motivo: "envio", error: err };
    }
    localUsers = localUsers.map(u => u.id === idUsuario
      ? { ...u, contrasena: hash, sesionVersion: (Number((u as any).sesionVersion) || 0) + 1, debeCambiarContrasena: true } as any
      : u);
    return { motivo: "ok", envio };
  }

  // Restablecimiento de contraseña — pública (sin sesión) por definición: el usuario que la pide
  // no puede iniciar sesión. Genera una contraseña temporal alfanumérica y la envía SOLO al
  // correo ya registrado para esa cuenta (nunca a uno que mande el cliente en el body, para que
  // esto no sirva para secuestrar cuentas ajenas). La respuesta es siempre el mismo mensaje
  // genérico, exista o no ese usuario/correo, para no permitir enumerar cuentas válidas.
  app.post("/api/forgot-password", async (req, res) => {
    const respuestaGenerica = { message: "Si el usuario existe, se envió un correo con una contraseña temporal." };
    let idCupo: number | string | undefined; // usuario con cupo reservado (se libera si algo falla)
    let completado = false;
    try {
      const identificador = String(req.body?.usuario || "").trim().toLowerCase();
      if (!identificador) {
        return res.status(400).json({ error: "Indique su usuario o correo." });
      }

      // Límite por IP: cuenta toda solicitud, exista o no el usuario.
      if (forgotPasswordIpLimitada(req.ip || "desconocida")) {
        console.warn(`[ForgotPassword] Límite por IP superado (ip=${req.ip}); no se procesa la solicitud.`);
        return res.json(respuestaGenerica);
      }

      let user: any;
      if (dbConnected && pool) {
        const [rows] = await pool.query(
          "SELECT * FROM usuarios WHERE LOWER(usuario) = ? OR LOWER(correo) = ?",
          [identificador, identificador]
        );
        user = (rows as any[]).map(row => normalizeRow(row, 'id_usuario'))[0];
      } else {
        user = localUsers.find(u => u.usuario.trim().toLowerCase() === identificador || u.correo.trim().toLowerCase() === identificador);
      }

      if (user && usuarioInactivo(user)) {
        console.warn(`[ForgotPassword] Usuario id=${user.id} inactivo; no se envía nada.`);
        return res.json(respuestaGenerica);
      }

      if (!user || !user.correo) {
        console.warn(`[ForgotPassword] ${!user ? "Sin coincidencia de usuario" : `Usuario id=${user.id} sin correo registrado`} para el identificador "${truncarIdentificador(identificador)}".`);
        return res.json(respuestaGenerica);
      }

      // Límite por usuario: se responde igual de genérico (sin enviar ni cambiar nada).
      if (forgotPasswordUsuarioLimitado(user.id)) {
        console.warn(`[ForgotPassword] Límite por usuario superado (usuario id=${user.id}, ip=${req.ip}); no se envía nada.`);
        return res.json(respuestaGenerica);
      }
      idCupo = user.id;

      // El correo se envía SIEMPRE a través del SMTP de la empresa de plataforma (id en
      // parametros_sistema) — no del SMTP de la empresa del usuario, que en la práctica casi nunca
      // está configurado por cada clínica. `company` (la empresa real del usuario) se sigue
      // usando para el nombre que aparece en el correo, solo cambia el transporte SMTP.
      const SMTP_COMPANIA_PLATAFORMA = idCompaniaPlataforma();
      const company = await fetchCompanyById(user.idCompania);
      const smtpConfig = await smtpPlataforma();

      if (!company || !smtpConfig || !smtpConfig.activo) {
        // No hay forma de avisarle a esta cuenta por correo — no se revela esto al cliente
        // (evitaría la protección contra enumeración de arriba), solo se registra en el servidor.
        console.error(`[ForgotPassword] No se pudo enviar contraseña temporal a "${user.usuario}": SMTP no configurado/activo para la empresa de plataforma (idCompania=${SMTP_COMPANIA_PLATAFORMA}).`);
        return res.json(respuestaGenerica);
      }

      // La clave se guarda en una transacción y SOLO se confirma si el SMTP acepta el correo: si el
      // envío falla, la contraseña actual del usuario queda intacta (no se bloquea la cuenta con una
      // clave que nunca recibió) y nunca sale un correo con una clave que no se guardó. Restablecer
      // también sube la versión de sesión y marca que debe cambiarse la clave temporal.
      const politica = politicaDesdeParametros(await leerParametrosSistema());
      let longitud: number;
      try {
        longitud = await longitudContrasenaTemporal(politica);
      } catch (err: any) {
        if (err instanceof ParametroFaltanteError) {
          // Respuesta genérica (sin revelar nada); el `finally` libera el cupo reservado.
          console.error(`[ForgotPassword] No se pudo generar la contraseña temporal para usuario id=${user.id}: ${err.message}`);
          return res.json(respuestaGenerica);
        }
        throw err;
      }
      const nuevaContrasena = generarContrasenaTemporal(longitud, politica);
      const hash = hashPassword(nuevaContrasena);

      const rendered = renderPasswordResetEmail({ company, user, nuevaContrasena });
      const resultado = await guardarContrasenaTemporalYEnviar({
        idUsuario: user.id,
        hash,
        enviar: () => sendMail(smtpConfig, { to: user.correo, subject: rendered.subject, html: rendered.html, text: rendered.text })
      });
      if (resultado.motivo !== "ok") {
        if (resultado.motivo === "envio") {
          const err = resultado.error;
          console.error("[ForgotPassword] Fallo SMTP al enviar a usuario id=" + user.id + ":", err?.code, err?.responseCode, err?.message);
        } else {
          console.warn(`[ForgotPassword] El usuario id=${user.id} cambió mientras se procesaba la solicitud; no se envía nada.`);
        }
        // Nada se modificó: el `finally` libera el cupo para reintentar sin esperar 5 minutos.
        return res.json(respuestaGenerica);
      }
      completado = true;
      const envio = resultado.envio!;
      cacheUsuariosVigentes.invalidate(user.id);

      console.log(`[ForgotPassword] Contraseña temporal enviada: usuario id=${user.id}, destinatario=${enmascararCorreo(user.correo)}, messageId=${envio.messageId}, accepted=${JSON.stringify(envio.accepted.map(enmascararCorreo))}, rejected=${JSON.stringify(envio.rejected.map(enmascararCorreo))}`);

      res.json(respuestaGenerica);
    } catch (err: any) {
      console.error("[ForgotPassword] Error:", err);
      res.status(500).json({ error: "No se pudo procesar la solicitud. Intente de nuevo." });
    } finally {
      // Ante cualquier salida sin éxito tras reservar el cupo, se libera.
      if (!completado && idCupo !== undefined) forgotUsuarioUltimoEnvio.delete(idCupo);
    }
  });

  // Solicitud de desbloqueo — pública (quien está bloqueado no puede iniciar sesión). NO cambia nada
  // en la BD: solo avisa por correo a los administradores activos de su empresa y de la plataforma.
  // La respuesta es siempre la misma (exista, esté activo o bloqueado) y se envía ANTES de mandar los
  // correos, que salen en segundo plano, para que ni el contenido ni el tiempo permitan enumerar
  // cuentas ni saber su estado.
  const solicitudesDesbloqueoHasta = new Map<number, number>(); // id usuario -> hasta cuándo no se acepta otra solicitud

  function limpiarSolicitudesDesbloqueo(ahora: number) {
    for (const [id, hasta] of solicitudesDesbloqueoHasta) {
      if (hasta <= ahora) solicitudesDesbloqueoHasta.delete(id);
    }
  }

  // Correos de los administradores activos de la empresa del usuario y de la plataforma (otros
  // usuarios), sin duplicados (minúsculas, trim) ni vacíos.
  async function destinatariosSolicitudDesbloqueo(user: any): Promise<Array<{ correo: string; nombre: string }>> {
    const idsEmpresas = Array.from(new Set([Number(user.idCompania), idCompaniaPlataforma()]));
    let admins: any[];
    if (dbConnected && pool) {
      const [rows] = await pool.query(
        "SELECT nombre, correo FROM usuarios WHERE idCompania IN (?) AND rol = 'Administrador' AND activo = 1 AND id_usuario <> ?",
        [idsEmpresas, user.id]
      );
      admins = rows as any[];
    } else {
      admins = localUsers.filter(u => idsEmpresas.includes(u.idCompania) && u.rol === "Administrador" && !usuarioInactivo(u) && u.id !== user.id);
    }
    const vistos = new Set<string>();
    const resultado: Array<{ correo: string; nombre: string }> = [];
    for (const a of admins) {
      const correo = String(a.correo ?? "").trim().toLowerCase();
      if (!correo || vistos.has(correo)) continue;
      vistos.add(correo);
      resultado.push({ correo, nombre: String(a.nombre ?? "") });
    }
    return resultado;
  }

  // Tarea en segundo plano: un correo por destinatario (no se exponen direcciones entre sí); un
  // fallo no impide los demás. Si no sale ninguno, se libera la reserva para poder reintentar.
  async function avisarSolicitudDesbloqueo(user: any): Promise<void> {
    let enviados = 0;
    try {
      const company = await fetchCompanyById(user.idCompania);
      const smtpConfig = await smtpPlataforma();
      if (!company || !smtpConfig || !smtpConfig.activo) {
        console.error(`[SolicitarDesbloqueo] SMTP de la plataforma no configurado/activo; no se avisó por el usuario id=${user.id}.`);
        return;
      }
      const destinatarios = await destinatariosSolicitudDesbloqueo(user);
      if (destinatarios.length === 0) {
        console.warn(`[SolicitarDesbloqueo] Sin administradores activos con correo para avisar por el usuario id=${user.id}.`);
        return;
      }
      for (const d of destinatarios) {
        try {
          const rendered = renderSolicitudDesbloqueoEmail({ company, user, destinatarioNombre: d.nombre });
          await sendMail(smtpConfig, { to: d.correo, subject: rendered.subject, html: rendered.html, text: rendered.text });
          enviados++;
        } catch (err: any) {
          console.error(`[SolicitarDesbloqueo] Fallo al enviar a ${enmascararCorreo(d.correo)} (usuario id=${user.id}):`, err?.code, err?.responseCode, err?.message);
        }
      }
      console.log(`[SolicitarDesbloqueo] Aviso enviado por el usuario id=${user.id} a ${enviados} de ${destinatarios.length} administradores.`);
    } catch (err: any) {
      console.error(`[SolicitarDesbloqueo] Error al avisar por el usuario id=${user.id}:`, err);
    } finally {
      if (enviados === 0) solicitudesDesbloqueoHasta.delete(user.id);
    }
  }

  app.post("/api/solicitar-desbloqueo", async (req, res) => {
    const respuestaGenerica = { message: "Si el usuario existe y está bloqueado, se avisó a su administrador." };
    try {
      const identificador = String(req.body?.usuario || "").trim().toLowerCase();
      if (!identificador) {
        return res.status(400).json({ error: "Indique su usuario o correo." });
      }

      if (forgotPasswordIpLimitada(req.ip || "desconocida")) {
        console.warn(`[SolicitarDesbloqueo] Límite por IP superado (ip=${req.ip}); no se procesa la solicitud.`);
        return res.json(respuestaGenerica);
      }

      let user: any;
      if (dbConnected && pool) {
        const [rows] = await pool.query(
          "SELECT * FROM usuarios WHERE LOWER(usuario) = ? OR LOWER(correo) = ?",
          [identificador, identificador]
        );
        user = (rows as any[]).map(row => normalizeRow(row, 'id_usuario'))[0];
      } else {
        user = localUsers.find(u => u.usuario.trim().toLowerCase() === identificador || u.correo.trim().toLowerCase() === identificador);
      }

      if (!user || !usuarioInactivo(user)) {
        console.warn(`[SolicitarDesbloqueo] ${!user ? "Sin coincidencia de usuario" : `Usuario id=${user.id} activo`} para el identificador "${truncarIdentificador(identificador)}"; no se envía nada.`);
        return res.json(respuestaGenerica);
      }

      let esperaMin: number;
      try {
        esperaMin = await parametroEntero("desbloqueo_solicitud_espera_min");
      } catch (err: any) {
        if (err instanceof ParametroFaltanteError) {
          console.error(`[SolicitarDesbloqueo] ${err.message} No se avisa por el usuario id=${user.id}.`);
          return res.json(respuestaGenerica);
        }
        throw err;
      }

      // Espera por usuario: se reserva antes de enviar (dos solicitudes simultáneas no duplican avisos).
      const ahora = Date.now();
      limpiarSolicitudesDesbloqueo(ahora);
      if ((solicitudesDesbloqueoHasta.get(user.id) ?? 0) > ahora) {
        console.warn(`[SolicitarDesbloqueo] Solicitud repetida del usuario id=${user.id} dentro de la espera; no se envía nada.`);
        return res.json(respuestaGenerica);
      }
      solicitudesDesbloqueoHasta.set(user.id, ahora + esperaMin * 60_000);

      // Se responde de inmediato y el aviso sale en segundo plano.
      res.json(respuestaGenerica);
      void avisarSolicitudDesbloqueo(user).catch(err => {
        console.error("[SolicitarDesbloqueo] Error inesperado en segundo plano:", err);
        solicitudesDesbloqueoHasta.delete(user.id);
      });
    } catch (err: any) {
      console.error("[SolicitarDesbloqueo] Error:", err);
      res.status(500).json({ error: "No se pudo procesar la solicitud. Intente de nuevo." });
    }
  });

  app.get("/api/me", async (req, res) => {
    const session = getSession(req);
    if (!session) return res.status(401).json({ error: "No autenticado." });

    const user = await fetchUserById(session.userId);
    if (!user || usuarioInactivo(user)) return res.status(401).json({ error: "No autenticado." });
    const company = await fetchCompanyById(session.idCompania);

    try {
      res.json({ user: sanitizeUser(user), company, ...banderasPlataforma(session), modulos: await modulosEfectivosDeUsuario(user) });
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // --- Parámetros del sistema (tabla parametros_sistema; caché de 60 s) ---
  let cacheParametros: { filas: Array<{ clave: string; valor: string }>; expira: number } | null = null;
  // Se lee en cada petición /api: al vencer la caché, las peticiones simultáneas comparten una sola consulta.
  let lecturaParametrosEnCurso: Promise<Array<{ clave: string; valor: string }>> | null = null;
  function leerParametrosSistema(): Promise<Array<{ clave: string; valor: string }>> {
    if (cacheParametros && cacheParametros.expira > Date.now()) return Promise.resolve(cacheParametros.filas);
    if (!lecturaParametrosEnCurso) {
      lecturaParametrosEnCurso = leerParametrosSistemaDeBd().finally(() => { lecturaParametrosEnCurso = null; });
    }
    return lecturaParametrosEnCurso;
  }

  async function leerParametrosSistemaDeBd(): Promise<Array<{ clave: string; valor: string }>> {
    let filas: Array<{ clave: string; valor: string }> = [];
    if (dbConnected && pool) {
      try {
        const [rows] = await pool.query("SELECT clave, valor FROM parametros_sistema");
        filas = (rows as any[]).map(r => ({ clave: String(r.clave), valor: String(r.valor) }));
      } catch (err: any) {
        // Fallo transitorio o tabla ausente: NO se guarda en caché (si se guardara la lista vacía,
        // la facturación quedaría sin URLs de Hacienda durante 60 s). Se usa la última lectura
        // buena si existe; si no, la lista vacía solo para esta petición.
        console.warn("[Parametros] No se pudieron leer parametros_sistema:", err?.code || err?.message);
        return cacheParametros?.filas ?? [];
      }
      aplicarIdCompaniaPlataforma(filas);
    }
    cacheParametros = { filas, expira: Date.now() + 60_000 };
    return filas;
  }

  // Id de la empresa de plataforma: se aplica en cada lectura buena de parametros_sistema. Si el
  // parámetro falta o es inválido se conserva el vigente (al arrancar, el valor de arranque de
  // server/companiaPlataforma.ts) y se avisa una sola vez en el registro.
  let avisoIdPlataformaFaltante = false;
  function aplicarIdCompaniaPlataforma(filas: Array<{ clave: string; valor: string }>) {
    const id = idPlataformaDesdeParametros(filas);
    if (id === null) {
      if (!avisoIdPlataformaFaltante) {
        console.warn(`[Parametros] Falta o es inválido «${CLAVE_ID_COMPANIA_PLATAFORMA}»; se usa la empresa de plataforma ${idCompaniaPlataforma()}. Aplique docs/sql/2026-11-26-saas-compania-plataforma.sql.`);
        avisoIdPlataformaFaltante = true;
      }
      return;
    }
    avisoIdPlataformaFaltante = false;
    if (id !== idCompaniaPlataforma()) console.log(`[Parametros] Empresa de plataforma: ${id}.`);
    establecerIdCompaniaPlataforma(id);
  }

  /** Descarta la caché de parametros_sistema (tras guardar parámetros desde un panel). */
  function invalidarCacheParametros() {
    cacheParametros = null;
  }

  // Carga inicial en cuanto la BD está lista (antes de eso pudo quedar en caché la lista vacía
  // del modo sin conexión, por eso se descarta la caché).
  baseDeDatosLista.then(() => {
    cacheParametros = null;
    return leerParametrosSistema();
  }).catch(err => console.error("[Parametros] Carga inicial fallida:", err));

  /** Valor de un parámetro del sistema (undefined si no existe), con la misma caché de 60 s. */
  async function parametro(clave: string): Promise<string | undefined> {
    return (await leerParametrosSistema()).find(p => p.clave === clave)?.valor;
  }

  class ParametroFaltanteError extends Error {}

  /** Entero positivo obligatorio de parametros_sistema; si falta o no es válido, ParametroFaltanteError. */
  async function parametroEntero(clave: string): Promise<number> {
    const n = parseInt((await parametro(clave)) ?? "", 10);
    if (!Number.isInteger(n) || n < 1) throw new ParametroFaltanteError(`Falta configurar el parámetro del sistema «${clave}».`);
    return n;
  }

  /** Longitud de las contraseñas temporales: parámetro de la BD (obligatorio) o, sin BD, el mínimo de la política. */
  async function longitudContrasenaTemporal(politica: ReturnType<typeof politicaDesdeParametros>): Promise<number> {
    if (dbConnected && pool) return parametroEntero("password_temporal_longitud");
    return politica.minLongitud; // sin BD no hay parámetros
  }

  /** Texto obligatorio de parametros_sistema; si falta, ParametroFaltanteError. */
  async function parametroRequerido(clave: string): Promise<string> {
    const v = ((await parametro(clave)) ?? "").trim();
    if (!v) throw new ParametroFaltanteError(`Falta configurar el parámetro del sistema «${clave}».`);
    return v;
  }

  /** URLs del IdP y de recepción y client_id del ambiente, leídos de parametros_sistema. */
  async function endpointsHaciendaPara(ambiente: AmbienteHacienda): Promise<EndpointsHacienda> {
    const filas = await leerParametrosSistema();
    return resolverEndpointsHacienda(ambiente, clave => filas.find(p => p.clave === clave)?.valor);
  }

  const limiteIntentosContrasena = crearLimiteIntentos();

  // Política vigente, para que la pantalla muestre los requisitos reales (vienen de la BD).
  app.get("/api/me/politica-contrasena", requireAuth, async (_req, res) => {
    const p = politicaDesdeParametros(await leerParametrosSistema());
    res.json({ minLongitud: p.minLongitud, requiereLetrasYNumeros: p.requiereLetrasYNumeros });
  });

  // Cambio de contraseña por el propio usuario: exige la actual, valida la nueva con la política de
  // la BD y sube la versión de sesión (cierra las demás sesiones). La sesión actual se renueva.
  app.post("/api/me/contrasena", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      const actual = String(req.body?.actual ?? "");
      const nueva = String(req.body?.nueva ?? "");
      const politica = politicaDesdeParametros(await leerParametrosSistema());

      if (limiteIntentosContrasena.bloqueado(session.userId, politica)) {
        return res.status(429).json({ error: `Demasiados intentos fallidos. Espere ${politica.ventanaMin} minutos e intente de nuevo.` });
      }
      if (!actual) return res.status(400).json({ error: "Indique su contraseña actual." });

      const user = await fetchUserById(session.userId);
      if (!user || usuarioInactivo(user)) return res.status(401).json({ error: "No autenticado." });
      // Tolera espacios accidentales al pegar la clave temporal (iPad): tal cual o recortada.
      if (passwordMatchesTolerante(user.contrasena, actual, !!Number((user as any).debeCambiarContrasena ?? 0)) === null) {
        limiteIntentosContrasena.registrarFallo(session.userId);
        console.warn(`[CambioContrasena] Contraseña actual incorrecta (usuario id=${session.userId}).`);
        return res.status(400).json({ error: "La contraseña actual no es correcta." });
      }

      const motivo = validarNuevaContrasena(nueva, politica);
      if (motivo) return res.status(400).json({ error: motivo });
      if (passwordMatches(user.contrasena, nueva)) {
        return res.status(400).json({ error: "La contraseña nueva debe ser distinta de la actual." });
      }

      const hash = hashPassword(nueva);
      let nuevaVersion: number;
      if (dbConnected && pool) {
        await pool.query("UPDATE usuarios SET contrasena = ?, sesionVersion = sesionVersion + 1, debeCambiarContrasena = 0 WHERE id_usuario = ?", [hash, session.userId]);
        const [rows] = await pool.query("SELECT sesionVersion FROM usuarios WHERE id_usuario = ?", [session.userId]);
        nuevaVersion = Number((rows as any[])[0]?.sesionVersion) || 0;
      } else {
        nuevaVersion = (Number((user as any).sesionVersion) || 0) + 1;
        localUsers = localUsers.map(u => u.id === session.userId ? { ...u, contrasena: hash, sesionVersion: nuevaVersion, debeCambiarContrasena: false } as any : u);
      }
      cacheUsuariosVigentes.invalidate(session.userId);
      limiteIntentosContrasena.limpiar(session.userId);

      // Token nuevo con la versión vigente: este dispositivo sigue conectado, los demás no.
      const token = createSessionToken({ userId: session.userId, idCompania: session.idCompania, rol: session.rol, sv: nuevaVersion });
      res.setHeader("Set-Cookie", serializeSessionCookie(token, SESSION_MAX_AGE_SECONDS));
      console.log(`[CambioContrasena] Contraseña actualizada (usuario id=${session.userId}); otras sesiones cerradas.`);
      res.json({ ok: true });
    } catch (err: any) {
      console.error("[CambioContrasena] Error:", err);
      res.status(500).json({ error: "No se pudo cambiar la contraseña. Intente de nuevo." });
    }
  });

  // Restablecimiento de la contraseña de un usuario de una empresa cliente por el administrador
  // SaaS. La clave temporal NUNCA se devuelve ni se registra: solo viaja por correo al correo
  // registrado en la BD. Con BD, el cambio, la bitácora y el envío van en una transacción que solo
  // se confirma si el SMTP aceptó el correo (nadie se queda con una clave que no recibió).
  // No usa el cupo de "olvidé mi contraseña": el soporte siempre puede ayudar. Solo evita dos
  // restablecimientos simultáneos del mismo usuario; al tener éxito desbloquea sus límites.
  // Un usuario bloqueado (inactivo) debe desbloquearse antes (POST /api/saas/usuarios/:id/estado).
  // Permite usuarios de la empresa de plataforma, salvo el propio administrador.
  const restableciendoUsuarios = new Set<number>();
  app.post("/api/saas/usuarios/:id/restablecer-contrasena", requireAuth, requireSaasAdmin, async (req, res) => {
    let idEnCurso: number | undefined; // usuario que ESTA petición añadió al conjunto
    try {
      const idUsuario = Number(req.params.id);
      const idCompania = Number(req.body?.idCompania);
      if (!Number.isInteger(idUsuario) || idUsuario < 1 || !Number.isInteger(idCompania) || idCompania < 1) {
        return res.status(400).json({ error: "Indique un usuario y una empresa válidos." });
      }
      if (idUsuario === sessionOf(req).userId) {
        return res.status(400).json({ error: "Cambie su propia contraseña desde Mi perfil." });
      }

      const user = await fetchUserById(idUsuario);
      if (!user || Number(user.idCompania) !== idCompania) {
        return res.status(404).json({ error: "El usuario no pertenece a la empresa indicada o no existe." });
      }
      if (usuarioInactivo(user)) {
        return res.status(409).json({
          error: "El usuario está bloqueado. Desbloquéelo antes de restablecer su contraseña.",
          codigo: "USUARIO_INACTIVO"
        });
      }
      if (!user.correo || !String(user.correo).trim()) {
        return res.status(400).json({ error: "El usuario no tiene correo registrado; agréguelo antes de restablecer." });
      }

      const company = await fetchCompanyById(idCompania);
      if (!company) return res.status(404).json({ error: "La empresa indicada no existe." });

      const smtpConfig = await smtpPlataforma();
      if (!smtpConfig || !smtpConfig.activo) {
        console.error(`[RestablecerContrasena] SMTP de la empresa de plataforma no configurado/activo; no se restablece al usuario id=${user.id}.`);
        return res.status(503).json({ error: "El correo de la plataforma no está configurado o activo; no se puede enviar la contraseña temporal." });
      }

      const politica = politicaDesdeParametros(await leerParametrosSistema());
      let longitud: number;
      try {
        longitud = await longitudContrasenaTemporal(politica);
      } catch (err: any) {
        if (err instanceof ParametroFaltanteError) return res.status(503).json({ error: mensajeErrorPublico(err) });
        throw err;
      }

      // Solo se evita el doble envío simultáneo (sin await entre comprobar y añadir).
      if (restableciendoUsuarios.has(user.id)) {
        return res.status(409).json({ error: "Ya se está restableciendo la contraseña de este usuario. Espere un momento." });
      }
      restableciendoUsuarios.add(user.id);
      idEnCurso = user.id;

      const nuevaContrasena = generarContrasenaTemporal(longitud, politica);
      const hash = hashPassword(nuevaContrasena);
      const rendered = renderPasswordResetEmail({ company, user, nuevaContrasena, origen: "plataforma" });
      const enviar = async () => {
        const envio = await sendMail(smtpConfig, { to: user.correo, subject: rendered.subject, html: rendered.html, text: rendered.text });
        const destino = String(user.correo).trim().toLowerCase();
        const aceptado = (envio.accepted || []).some((a: any) => String(a).trim().toLowerCase() === destino);
        if (!aceptado) throw new Error("El destinatario no fue aceptado por el servidor SMTP.");
        return envio;
      };
      const falloEnvio = (err: any) => {
        console.error(`[RestablecerContrasena] Fallo al enviar a usuario id=${user.id}:`, err?.code, err?.responseCode, err?.message);
        return res.status(502).json({ error: "No se pudo enviar el correo; la contraseña no se modificó." });
      };

      const resultado = await guardarContrasenaTemporalYEnviar({
        idUsuario: user.id,
        hash,
        activoEnCompania: idCompania,
        bitacora: async (connection) => {
          await connection.query(
            "INSERT INTO bitacora_saas (accion, idUsuarioAdmin, idUsuarioAfectado, idCompaniaAfectada, ip) VALUES (?, ?, ?, ?, ?)",
            ["RESTABLECER_CONTRASENA", sessionOf(req).userId, user.id, idCompania, req.ip || null]
          );
        },
        enviar
      });
      if (resultado.motivo !== "ok") {
        if (resultado.motivo === "conflicto") {
          return res.status(409).json({ error: "El usuario cambió mientras se procesaba la solicitud; intente de nuevo." });
        }
        return falloEnvio(resultado.error);
      }
      const envio = resultado.envio!;

      cacheUsuariosVigentes.invalidate(user.id);
      // Éxito: el usuario queda desbloqueado por completo (intentos fallidos y cupo de "olvidé mi contraseña").
      limiteIntentosContrasena.limpiar(user.id);
      forgotUsuarioUltimoEnvio.delete(user.id);
      const correoEnmascarado = enmascararCorreo(user.correo);
      console.log(`[RestablecerContrasena] Contraseña temporal enviada: usuario id=${user.id}, idCompania=${idCompania}, admin id=${sessionOf(req).userId}, destinatario=${correoEnmascarado}, messageId=${envio.messageId}`);
      res.json({ ok: true, correo: correoEnmascarado });
    } catch (err: any) {
      console.error("[RestablecerContrasena] Error:", err);
      res.status(500).json({ error: "No se pudo restablecer la contraseña. Intente de nuevo." });
    } finally {
      // Solo lo quita quien lo añadió (un 409 por doble envío no debe liberar al otro).
      if (idEnCurso !== undefined) restableciendoUsuarios.delete(idEnCurso);
    }
  });

  // Bloquear / desbloquear a cualquier usuario (también de la empresa de plataforma) desde el panel
  // SaaS. Con BD todo va en una transacción que serializa por empresa (fila de companias FOR UPDATE)
  // para respetar maxUsuarios y la regla del último administrador de la plataforma. Bloquear sube
  // sesionVersion (cierra sus sesiones). No envía correos.
  app.post("/api/saas/usuarios/:id/estado", requireAuth, requireSaasAdmin, async (req, res) => {
    try {
      const idUsuario = Number(req.params.id);
      const idCompania = Number(req.body?.idCompania);
      const activoNuevo = req.body?.activo;
      if (!Number.isInteger(idUsuario) || idUsuario < 1 || !Number.isInteger(idCompania) || idCompania < 1 || typeof activoNuevo !== "boolean") {
        return res.status(400).json({ error: "Indique un usuario, una empresa y un estado válidos." });
      }
      const idAdmin = sessionOf(req).userId;
      if (idUsuario === idAdmin) {
        return res.status(400).json({ error: "No puede bloquear su propio usuario." });
      }
      const esPlataforma = esCompaniaPlataforma(idCompania);
      const accion = activoNuevo ? "DESBLOQUEAR_USUARIO" : "BLOQUEAR_USUARIO";
      let decision: DecisionCambioEstado;

      if (dbConnected && pool) {
        const connection = await pool.getConnection();
        try {
          await connection.beginTransaction();
          // Orden fijo (empresa y luego usuario) para evitar bloqueos cruzados.
          const [companyRows] = await connection.query("SELECT maxUsuarios FROM companias WHERE id_compania = ? FOR UPDATE", [idCompania]);
          const maxUsuarios = Number((companyRows as any[])[0]?.maxUsuarios ?? 5);
          const [userRows] = await connection.query("SELECT id_usuario, rol, activo FROM usuarios WHERE id_usuario = ? AND idCompania = ? FOR UPDATE", [idUsuario, idCompania]);
          const fila = (userRows as any[])[0];
          if (!fila) {
            await connection.rollback();
            return res.status(404).json({ error: "El usuario no pertenece a la empresa indicada o no existe." });
          }
          const [activosRows] = await connection.query("SELECT COUNT(*) as count FROM usuarios WHERE idCompania = ? AND activo = 1", [idCompania]);
          const [adminsRows] = await connection.query("SELECT COUNT(*) as count FROM usuarios WHERE idCompania = ? AND rol = 'Administrador' AND activo = 1 AND id_usuario <> ?", [idCompania, idUsuario]);
          decision = decidirCambioEstado({
            activoActual: !usuarioInactivo(fila),
            activoNuevo,
            esPropio: false,
            esCompaniaPlataforma: esPlataforma,
            rol: String(fila.rol),
            activosEnEmpresa: Number((activosRows as any[])[0].count),
            maxUsuarios,
            otrosAdminsActivos: Number((adminsRows as any[])[0].count)
          });
          if (decision.resultado === "aplicar") {
            await connection.query(
              "UPDATE usuarios SET activo = ?, sesionVersion = sesionVersion + ? WHERE id_usuario = ? AND idCompania = ?",
              [activoNuevo ? 1 : 0, activoNuevo ? 0 : 1, idUsuario, idCompania]
            );
            await connection.query(
              "INSERT INTO bitacora_saas (accion, idUsuarioAdmin, idUsuarioAfectado, idCompaniaAfectada, ip) VALUES (?, ?, ?, ?, ?)",
              [accion, idAdmin, idUsuario, idCompania, req.ip || null]
            );
            await connection.commit();
          } else {
            await connection.rollback();
          }
        } catch (err) {
          try { await connection.rollback(); } catch { /* la conexión ya pudo cerrarse */ }
          throw err;
        } finally {
          connection.release();
        }
      } else {
        const existente = localUsers.find(u => u.id === idUsuario && u.idCompania === idCompania);
        if (!existente) {
          return res.status(404).json({ error: "El usuario no pertenece a la empresa indicada o no existe." });
        }
        decision = decidirCambioEstado({
          activoActual: !usuarioInactivo(existente),
          activoNuevo,
          esPropio: false,
          esCompaniaPlataforma: esPlataforma,
          rol: String(existente.rol),
          activosEnEmpresa: localUsers.filter(u => u.idCompania === idCompania && !usuarioInactivo(u)).length,
          maxUsuarios: Number(localCompanies.find(c => c.id === idCompania)?.maxUsuarios ?? 5),
          otrosAdminsActivos: localUsers.filter(u => u.idCompania === idCompania && u.rol === "Administrador" && !usuarioInactivo(u) && u.id !== idUsuario).length
        });
        if (decision.resultado === "aplicar") {
          localUsers = localUsers.map(u => u.id === idUsuario
            ? { ...u, activo: activoNuevo, sesionVersion: (Number((u as any).sesionVersion) || 0) + (activoNuevo ? 0 : 1) } as any
            : u);
        }
      }

      if (decision.resultado === "limite" || decision.resultado === "ultimo-admin") {
        return res.status(400).json({ error: decision.error });
      }
      if (decision.resultado === "aplicar") {
        cacheUsuariosVigentes.invalidate(idUsuario);
        console.log(`[EstadoUsuario] ${accion}: usuario id=${idUsuario}, idCompania=${idCompania}, admin id=${idAdmin}`);
      }
      // Desbloquear (también si ya estaba activo) limpia los límites en memoria del usuario.
      if (activoNuevo) {
        limiteIntentosContrasena.limpiar(idUsuario);
        forgotUsuarioUltimoEnvio.delete(idUsuario);
      }
      res.json({ ok: true, activo: activoNuevo });
    } catch (err: any) {
      console.error("[EstadoUsuario] Error:", err);
      res.status(500).json({ error: "No se pudo cambiar el estado del usuario. Intente de nuevo." });
    }
  });

  // DB Connection Status Endpoint
  app.get("/api/db-status", async (req, res) => {
    // Público: solo el estado, nunca host, puerto, base ni el texto del error.
    // procedimientos: versión de los procedimientos almacenados esperada vs instalada (se refresca si no coinciden).
    const procedimientos = dbConnected ? await verificarProcedimientos() : estadoProcedimientos;
    res.json({ connected: dbConnected, procedimientos: { esperada: procedimientos.esperada, instalada: procedimientos.instalada, ok: procedimientos.ok } });
  });

  // --- API Routes for Database Management (Dual Mode) ---

  // 1. Companies
  app.get("/api/companies", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      if (dbConnected && pool) {
        const [rows] = isSaasAdmin(session)
          ? await pool.query("SELECT * FROM companias")
          : await pool.query("SELECT * FROM companias WHERE id_compania = ?", [session.idCompania]);
        const companias = (rows as any[]).map(row => normalizeRow(row, 'id_compania'));
        await Promise.all(companias.map(async c => {
          c.horarioAtencion = await fetchHorarioAtencionCompania(c.id);
          c.horarioDomicilio = await fetchHorarioDomicilioCompania(c.id);
          const terminos = await terminosDePerfil(c.perfilCompania);
          if (terminos) c.terminos = terminos; // solo Legal
          c.especialidades = await especialidadesDePerfil(c.perfilCompania);
        }));
        res.json(companias);
      } else {
        res.json(isSaasAdmin(session) ? localCompanies : localCompanies.filter(c => c.id === session.idCompania));
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/companies", async (req, res) => {
    try {
      const c = req.body;

      // Editing an existing company requires being its Administrador (or the SaaS admin) — a
      // missing c.id is the public self-registration flow (new clinic signup) and stays open.
      if (c.id) {
        const session = getSession(req);
        const authorized = !!session && (isSaasAdmin(session) || (session.idCompania === parseInt(c.id) && session.rol === "Administrador"));
        if (!authorized) {
          return res.status(403).json({ error: "No autorizado para modificar esta empresa." });
        }
      }

      // Alta (autorregistro): datos fiscales completos y válidos desde el inicio, porque son los que
      // usa el ERP para facturar la suscripción. La identificación se guarda solo con dígitos.
      if (!c.id) {
        const problemaAlta = errorDatosFiscalesAlta(c);
        if (problemaAlta) return res.status(400).json({ error: problemaAlta });
        c.identificacion = soloDigitosIdentificacion(c.identificacion);
        c.razonSocial = String(c.razonSocial).trim();
        c.correoEmisor = String(c.correoEmisor).trim();
        // Los valores iniciales de cada perfil (IVA, actividad, logo, confirmación de citas) viven en la BD.
        if (dbConnected && pool) {
          const [perfilRows] = await pool.query("SELECT * FROM perfiles_compania WHERE perfil = ?", [c.perfilCompania]);
          const perfil = (perfilRows as any[])[0];
          if (!perfil) {
            return res.status(503).json({ error: `Falta configurar el perfil de empresa "${c.perfilCompania}" en la base de datos (perfiles_compania).` });
          }
          c.ivaPorDefecto = Number(perfil.ivaPorDefecto);
          if (!String(c.actividadEconomica ?? "").trim()) c.actividadEconomica = perfil.actividadEconomica ?? "";
          else {
            // Actividad elegida por la persona: si su código tiene IVA en actividades_iva, ese manda sobre el del perfil.
            const [ivaActividad] = await ivaSugeridoPorActividad([String(c.actividadEconomica).trim()]);
            if (ivaActividad != null) c.ivaPorDefecto = ivaActividad;
          }
          c.logoUrl = perfil.logoUrl ?? c.logoUrl ?? "";
          c.requiereConfirmacionCitas = !!perfil.requiereConfirmacionCitas;
        }
      }

      // Campos comerciales del SaaS (estado, límite de usuarios, cuota y vencimiento): solo los fija el
      // SaaS admin. En el autorregistro público la empresa nace PENDIENTE con el límite configurado, y el
      // Administrador de una clínica no puede cambiar los suyos (se conservan los guardados).
      const puedeEditarCamposSaas = !!c.id && isSaasAdmin(getSession(req));
      const camposSaasDeAlta = async () => ({
        estadoSaas: "PENDIENTE" as Company["estadoSaas"],
        maxUsuarios: await parametroEntero("saas_max_usuarios_defecto"),
        montoMensual: null,
        proximoVencimiento: null
      });

      // Plazos de crédito (Parámetros contables): si no vienen se conserva el guardado o el predeterminado de la BD.
      const plazoOpcional = (v: any) => (v == null || v === "" ? null : Number(v));
      const plazoClientes = plazoOpcional(c.plazoCreditoClientesDias);
      const plazoProveedores = plazoOpcional(c.plazoCreditoProveedoresDias);
      if ([plazoClientes, plazoProveedores].some(v => v != null && !(Number.isInteger(v) && v > 0))) {
        return res.status(400).json({ error: "Los plazos de crédito deben ser un número entero de días mayor que cero." });
      }

      // Horario de citas a domicilio: undefined = no viene (se conserva), null = usar horario de atención.
      let horarioDomicilioNormalizado: HorarioDomicilio | null | undefined;
      try {
        horarioDomicilioNormalizado = c.horarioDomicilio === undefined ? undefined : normalizarHorarioDomicilio(c.horarioDomicilio);
      } catch (err: any) {
        if (err instanceof HorarioDomicilioInvalidoError) return res.status(400).json({ error: mensajeErrorPublico(err) });
        throw err;
      }

      // Reservas en línea por tipo de visita: undefined = no viene (se conserva lo guardado / el predeterminado).
      const flagReserva = (v: any) => (v === undefined || v === null ? null : (v ? 1 : 0));
      const reservaConsultorio = flagReserva(c.reservaAutoConsultorio);
      const reservaDomicilio = flagReserva(c.reservaAutoDomicilio);
      const whatsappProvisto = c.whatsappReservas !== undefined;
      const mensajeProvisto = c.mensajeWhatsappReservas !== undefined;
      let whatsappNormalizado: string | null = null;
      try {
        whatsappNormalizado = normalizarWhatsapp(c.whatsappReservas);
      } catch (err: any) {
        if (err instanceof WhatsappInvalidoError) return res.status(400).json({ error: mensajeErrorPublico(err) });
        throw err;
      }
      const mensajeWhatsapp = normalizarMensajeWhatsapp(c.mensajeWhatsappReservas);
      // Qué tipos de visita acepta la página pública: undefined/null = no viene (se conserva lo guardado).
      const reservasEnLinea: string | null = c.reservasEnLinea == null ? null : c.reservasEnLinea;
      if (reservasEnLinea !== null && !esReservasEnLinea(reservasEnLinea)) {
        return res.status(400).json({ error: "El valor de reservas en línea no es válido. Use: TODAS, SOLO_CONSULTORIO, SOLO_DOMICILIO o NINGUNA." });
      }
      if (whatsappProvisto) c.whatsappReservas = whatsappNormalizado;
      if (mensajeProvisto) c.mensajeWhatsappReservas = mensajeWhatsapp;

      // Parámetros de agenda y reserva en línea (rangos en src/utils/reservaConfig.ts). Ausente = se conserva lo
      // guardado. Solo se aplican al editar una empresa existente; el autorregistro público nace con los DEFAULT de la BD.
      const errorReserva = errorConfigReserva(c);
      if (errorReserva) return res.status(400).json({ error: errorReserva });
      const leerConfigReserva = (clave: keyof ConfigReserva) => (c.id ? valorConfigReserva(c, clave) : null);
      const paso = leerConfigReserva("pasoMinutos");
      const duracionConsultorio = leerConfigReserva("duracionConsultorioMin");
      const duracionDomicilio = leerConfigReserva("duracionDomicilioMin");
      const anticipacionMin = leerConfigReserva("anticipacionMinMinutos");
      const diasMaxAdelanto = leerConfigReserva("diasMaxAdelanto");
      const trasladoDefecto = leerConfigReserva("maxTiempoTrasladoDefectoMin");
      // Autogestión de la cita por el paciente (docs/sql/2026-12-11-reservas-autogestion.sql). Solo se escriben si la
      // migración está aplicada; si no, el guardado de la empresa sigue funcionando sin ellas.
      const autogestionAplicada = !(dbConnected && pool) || await columnaExiste("companias", "reservaPermiteCancelarPaciente");
      const permiteCancelar = autogestionAplicada ? leerConfigReserva("permiteCancelarPaciente") : null;
      const permiteReprogramar = autogestionAplicada ? leerConfigReserva("permiteReprogramarPaciente") : null;
      const cancelacionMinHoras = autogestionAplicada ? leerConfigReserva("cancelacionMinHoras") : null;
      const reprogramacionMinHoras = autogestionAplicada ? leerConfigReserva("reprogramacionMinHoras") : null;
      const maxReprogramaciones = autogestionAplicada ? leerConfigReserva("maxReprogramaciones") : null;
      // Se devuelven normalizados (enteros); si no vinieron, lo guardado o el valor por defecto.
      const aplicarConfigReservaAlRespuesta = (guardado: Record<string, any> | undefined) => {
        const efectiva = configReservaDe({ ...(guardado ?? {}), ...Object.fromEntries(Object.entries({
          reservaPasoMinutos: paso, reservaDuracionConsultorioMin: duracionConsultorio, reservaDuracionDomicilioMin: duracionDomicilio,
          reservaAnticipacionMinMinutos: anticipacionMin, reservaDiasMaxAdelanto: diasMaxAdelanto, maxTiempoTrasladoDefectoMin: trasladoDefecto,
          reservaPermiteCancelarPaciente: permiteCancelar, reservaPermiteReprogramarPaciente: permiteReprogramar,
          reservaCancelacionMinHoras: cancelacionMinHoras, reservaReprogramacionMinHoras: reprogramacionMinHoras, reservaMaxReprogramaciones: maxReprogramaciones
        }).filter(([, v]) => v !== null)) });
        c.reservaPermiteCancelarPaciente = efectiva.permiteCancelarPaciente;
        c.reservaPermiteReprogramarPaciente = efectiva.permiteReprogramarPaciente;
        c.reservaCancelacionMinHoras = efectiva.cancelacionMinHoras;
        c.reservaReprogramacionMinHoras = efectiva.reprogramacionMinHoras;
        c.reservaMaxReprogramaciones = efectiva.maxReprogramaciones;
        c.reservaPasoMinutos = efectiva.pasoMinutos;
        c.reservaDuracionConsultorioMin = efectiva.duracionConsultorioMin;
        c.reservaDuracionDomicilioMin = efectiva.duracionDomicilioMin;
        c.reservaAnticipacionMinMinutos = efectiva.anticipacionMinMinutos;
        c.reservaDiasMaxAdelanto = efectiva.diasMaxAdelanto;
        c.maxTiempoTrasladoDefectoMin = efectiva.maxTiempoTrasladoDefectoMin;
      };

      if (dbConnected && pool) {
        if (c.id) {
          const [exists] = await pool.query("SELECT * FROM companias WHERE id_compania = ?", [c.id]);
          if ((exists as any).length > 0) {
            // Tipo e identificación: undefined = se conserva lo guardado; si cambian se validan y se guardan solo
            // con dígitos; si no cambian se deja el valor guardado tal cual, aunque sea antiguo o con otro formato.
            {
              const guardado = (exists as any[])[0];
              const tipoEnviado = c.tipoIdentificacion === undefined ? guardado.tipoIdentificacion : c.tipoIdentificacion;
              const idEnviada = c.identificacion === undefined ? guardado.identificacion : c.identificacion;
              const cambio = tipoEnviado !== guardado.tipoIdentificacion || normalizarIdentificacion(idEnviada) !== normalizarIdentificacion(guardado.identificacion);
              if (cambio) {
                if (!esTipoIdentificacion(tipoEnviado)) return res.status(400).json({ error: "El tipo de identificación no es válido." });
                const problema = errorIdentificacion(tipoEnviado, String(idEnviada ?? ""));
                if (problema) return res.status(400).json({ error: problema });
                c.tipoIdentificacion = tipoEnviado;
                c.identificacion = soloDigitosIdentificacion(idEnviada);
              } else {
                c.tipoIdentificacion = guardado.tipoIdentificacion;
                c.identificacion = guardado.identificacion;
              }
            }
            if (!puedeEditarCamposSaas) {
              const actual = (exists as any[])[0];
              c.estadoSaas = actual.estadoSaas;
              c.maxUsuarios = actual.maxUsuarios;
              c.montoMensual = actual.montoMensual;
              c.proximoVencimiento = actual.proximoVencimiento;
            }
            await pool.query(
              "UPDATE companias SET reservasEnLinea = COALESCE(?, reservasEnLinea), reservaAutoConsultorio = COALESCE(?, reservaAutoConsultorio), reservaAutoDomicilio = COALESCE(?, reservaAutoDomicilio), whatsappReservas = IF(?, ?, whatsappReservas), mensajeWhatsappReservas = IF(?, ?, mensajeWhatsappReservas), nombreComercial = ?, razonSocial = ?, tipoIdentificacion = ?, identificacion = ?, correoEmisor = ?, ivaPorDefecto = ?, colorPrimario = ?, colorSidebar = ?, logoUrl = ?, actividadEconomica = ?, perfilCompania = ?, estadoSaas = ?, maxUsuarios = ?, montoMensual = ?, proximoVencimiento = ?, requiereConfirmacionCitas = ?, provincia = ?, canton = ?, distrito = ?, otrasSenas = ?, regimenSimplificado = ?, plazoCreditoClientesDias = COALESCE(?, plazoCreditoClientesDias), plazoCreditoProveedoresDias = COALESCE(?, plazoCreditoProveedoresDias), reservaPasoMinutos = COALESCE(?, reservaPasoMinutos), reservaDuracionConsultorioMin = COALESCE(?, reservaDuracionConsultorioMin), reservaDuracionDomicilioMin = COALESCE(?, reservaDuracionDomicilioMin), reservaAnticipacionMinMinutos = COALESCE(?, reservaAnticipacionMinMinutos), reservaDiasMaxAdelanto = COALESCE(?, reservaDiasMaxAdelanto), maxTiempoTrasladoDefectoMin = COALESCE(?, maxTiempoTrasladoDefectoMin) WHERE id_compania = ?",
              [
                reservasEnLinea, reservaConsultorio, reservaDomicilio, whatsappProvisto ? 1 : 0, whatsappNormalizado, mensajeProvisto ? 1 : 0, mensajeWhatsapp,
                c.nombreComercial, c.razonSocial, c.tipoIdentificacion, c.identificacion, c.correoEmisor, parseFloat(c.ivaPorDefecto), c.colorPrimario, c.colorSidebar, c.logoUrl, c.actividadEconomica, c.perfilCompania,
                c.estadoSaas, c.maxUsuarios, c.montoMensual != null ? c.montoMensual : null, c.proximoVencimiento || null, c.requiereConfirmacionCitas ? 1 : 0,
                c.provincia || null, c.canton || null, c.distrito || null, c.otrasSenas || null, c.regimenSimplificado ? 1 : 0,
                plazoClientes, plazoProveedores,
                paso, duracionConsultorio, duracionDomicilio, anticipacionMin, diasMaxAdelanto, trasladoDefecto,
                c.id
              ]
            );
            if (autogestionAplicada) {
              await pool.query(
                "UPDATE companias SET reservaPermiteCancelarPaciente = COALESCE(?, reservaPermiteCancelarPaciente), reservaPermiteReprogramarPaciente = COALESCE(?, reservaPermiteReprogramarPaciente), reservaCancelacionMinHoras = COALESCE(?, reservaCancelacionMinHoras), reservaReprogramacionMinHoras = COALESCE(?, reservaReprogramacionMinHoras), reservaMaxReprogramaciones = COALESCE(?, reservaMaxReprogramaciones) WHERE id_compania = ?",
                [permiteCancelar, permiteReprogramar, cancelacionMinHoras, reprogramacionMinHoras, maxReprogramaciones, c.id]
              );
            }
            aplicarConfigReservaAlRespuesta((exists as any[])[0]);
            c.reservasEnLinea = normalizarReservasEnLinea(reservasEnLinea ?? (exists as any[])[0].reservasEnLinea);
            await guardarHorarioAtencionCompania(pool, c.id, c.horarioAtencion);
            if (horarioDomicilioNormalizado !== undefined) await guardarHorarioDomicilioCompania(c.id, horarioDomicilioNormalizado);
            // Integración con el ERP: si cambió un dato que el ERP conoce del suscriptor, se le envía
            // (en segundo plano; nunca hace fallar el guardado).
            const antes = (exists as any[])[0];
            const idEditada = Number(c.id);
            if (!esCompaniaPlataforma(idEditada)) {
              if (antes.estadoSaas !== c.estadoSaas) erpServicio.alCambiarEstadoSaas(idEditada, c.estadoSaas).catch(() => {});
              else if (cambiaronDatosSuscriptor(antes, c)) erpServicio.solicitarSincronizacion(idEditada);
            }
            c.especialidades = await especialidadesDePerfil(c.perfilCompania);
            return res.json(c);
          }
        }
        if (!puedeEditarCamposSaas) Object.assign(c, await camposSaasDeAlta());
        else if (!c.maxUsuarios) c.maxUsuarios = (await camposSaasDeAlta()).maxUsuarios;
        const [result] = await pool.query(
          "INSERT INTO companias (nombreComercial, razonSocial, tipoIdentificacion, identificacion, correoEmisor, ivaPorDefecto, colorPrimario, colorSidebar, logoUrl, actividadEconomica, perfilCompania, estadoSaas, maxUsuarios, montoMensual, proximoVencimiento, requiereConfirmacionCitas, provincia, canton, distrito, otrasSenas, regimenSimplificado, plazoCreditoClientesDias, plazoCreditoProveedoresDias, reservaAutoConsultorio, reservaAutoDomicilio, whatsappReservas, mensajeWhatsappReservas, reservasEnLinea) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, DEFAULT(plazoCreditoClientesDias)), COALESCE(?, DEFAULT(plazoCreditoProveedoresDias)), COALESCE(?, 1), COALESCE(?, 1), ?, ?, COALESCE(?, DEFAULT(reservasEnLinea)))",
          [
            c.nombreComercial, c.razonSocial, c.tipoIdentificacion, c.identificacion, c.correoEmisor, parseFloat(c.ivaPorDefecto), c.colorPrimario, c.colorSidebar, c.logoUrl, c.actividadEconomica, c.perfilCompania,
            c.estadoSaas || 'PENDIENTE', c.maxUsuarios, c.montoMensual != null ? c.montoMensual : null, c.proximoVencimiento || null, c.requiereConfirmacionCitas ? 1 : 0,
            c.provincia || null, c.canton || null, c.distrito || null, c.otrasSenas || null, c.regimenSimplificado ? 1 : 0,
            plazoClientes, plazoProveedores,
            reservaConsultorio, reservaDomicilio, whatsappNormalizado, mensajeWhatsapp, reservasEnLinea
          ]
        );
        c.id = (result as any).insertId;
        aplicarConfigReservaAlRespuesta(undefined);
        c.reservasEnLinea = normalizarReservasEnLinea(reservasEnLinea);
        await guardarHorarioAtencionCompania(pool, c.id, c.horarioAtencion);
        if (horarioDomicilioNormalizado !== undefined) await guardarHorarioDomicilioCompania(c.id, horarioDomicilioNormalizado);

        // Servicios por defecto del perfil, leídos de servicios_defecto_perfil (editable en la BD).
        const conEspecialidad = await columnaExiste("servicios_defecto_perfil", "especialidad") && await columnaExiste("servicios", "especialidad");
        const [defectoRows] = await pool.query(
          `SELECT nombre, precio, porcentajeIva, duracionMinutos, codigoCabys, unidadMedida, precioVariable${conEspecialidad ? ", especialidad" : ""} FROM servicios_defecto_perfil WHERE perfil = ? AND activo = 1 ORDER BY orden, id`,
          [c.perfilCompania]
        );
        for (const s of defectoRows as any[]) {
          await pool.query(
            `INSERT INTO servicios (idCompania, nombre, precio, porcentajeIva, duracionMinutos, codigoCabys, unidadMedida, activo, precioVariable${conEspecialidad ? ", especialidad" : ""}) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?${conEspecialidad ? ", ?" : ""})`,
            [c.id, s.nombre, s.precioVariable ? 0 : Number(s.precio), s.porcentajeIva != null ? Number(s.porcentajeIva) : null, s.duracionMinutos, s.codigoCabys, s.unidadMedida, s.precioVariable ? 1 : 0, ...(conEspecialidad ? [normalizarEspecialidad(s.especialidad)] : [])]
          );
        }

        // Avisar a los administradores de la empresa de plataforma de que
        // hay una empresa nueva pendiente de revisión/aprobación. Best-effort:
        // un fallo de correo no debe impedir que la empresa quede creada.
        const idPlataforma = idCompaniaPlataforma();
        if (c.id !== idPlataforma) {
          try {
            const [platRows] = await pool.query("SELECT * FROM companias WHERE id_compania = ?", [idPlataforma]);
            const platformCompany: Company | undefined = (platRows as any[]).map(row => normalizeRow(row, 'id_compania'))[0];
            const [smtpRows] = await pool.query("SELECT * FROM compania_smtp_config WHERE idCompania = ?", [idPlataforma]);
            const smtpRow = (smtpRows as any[])[0];
            const platformSmtp: CompaniaSmtpConfig | undefined = smtpRow ? { ...smtpRow, activo: !!smtpRow.activo } : undefined;
            const [adminRows] = await pool.query("SELECT * FROM usuarios WHERE idCompania = ? AND rol = 'Administrador'", [idPlataforma]);
            const adminUsers = (adminRows as any[]).map(row => normalizeRow(row, 'id_usuario'));

            if (platformCompany && platformSmtp && platformSmtp.activo && adminUsers.length > 0) {
              const rendered = renderNuevaEmpresaEmail({ platformCompany, nuevaEmpresa: c });
              for (const admin of adminUsers) {
                if (admin.correo) {
                  await sendMail(platformSmtp, { to: admin.correo, subject: rendered.subject, html: rendered.html, text: rendered.text });
                }
              }
            } else {
              console.log("[SaaS] Notificación de nueva empresa omitida (sin SMTP de plataforma activo o sin administradores destinatarios).");
            }
          } catch (mailErr: any) {
            console.error("[SaaS] Error enviando correo de nueva empresa a administradores de plataforma:", mailErr.message || mailErr);
          }
        }

        c.especialidades = await especialidadesDePerfil(c.perfilCompania);
        res.json(c);
      } else {
        if (horarioDomicilioNormalizado !== undefined) c.horarioDomicilio = horarioDomicilioNormalizado;
        const actualLocal = c.id ? localCompanies.find(item => item.id === Number(c.id)) : undefined;
        if (!puedeEditarCamposSaas) {
          if (actualLocal) {
            c.estadoSaas = actualLocal.estadoSaas;
            c.maxUsuarios = actualLocal.maxUsuarios;
            c.montoMensual = actualLocal.montoMensual;
            c.proximoVencimiento = actualLocal.proximoVencimiento;
          } else {
            Object.assign(c, await camposSaasDeAlta());
          }
        }
        c.reservasEnLinea = normalizarReservasEnLinea(reservasEnLinea ?? actualLocal?.reservasEnLinea);
        aplicarConfigReservaAlRespuesta(actualLocal);
        if (c.id) {
          localCompanies = localCompanies.map(item => item.id === c.id ? c : item);
        } else {
          c.id = Math.max(0, ...localCompanies.map(item => item.id)) + 1;
          localCompanies.push(c);
          for (const s of serviciosDefectoParaPerfil(c.perfilCompania)) {
            localServicios.push({ ...s, id: Math.max(0, ...localServicios.map(item => item.id)) + 1, idCompania: c.id });
          }
        }
        c.especialidades = [];
        res.json(c);
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  /** Datos para los correos de la plataforma a una empresa: empresa y SMTP de la plataforma y el
   * primer Administrador de la empresa destino. */
  async function correoPlataformaPara(companyId: number): Promise<{ platformCompany?: Company; platformSmtp?: CompaniaSmtpConfig; adminUser?: any }> {
    const idPlataforma = idCompaniaPlataforma();
    if (dbConnected && pool) {
      const [platRows] = await pool.query("SELECT * FROM companias WHERE id_compania = ?", [idPlataforma]);
      const platformCompany = (platRows as any[]).map(row => normalizeRow(row, 'id_compania'))[0];
      const [smtpRows] = await pool.query("SELECT * FROM compania_smtp_config WHERE idCompania = ?", [idPlataforma]);
      const smtpRow = (smtpRows as any[])[0];
      const platformSmtp = smtpRow ? { ...smtpRow, activo: !!smtpRow.activo } : undefined;
      const [userRows] = await pool.query("SELECT * FROM usuarios WHERE idCompania = ? AND rol = 'Administrador' LIMIT 1", [companyId]);
      const adminUser = (userRows as any[]).map(row => normalizeRow(row, 'id_usuario'))[0];
      return { platformCompany, platformSmtp, adminUser };
    }
    return {
      platformCompany: localCompanies.find(c => c.id === idPlataforma),
      platformSmtp: localSmtpConfigs.find(s => s.idCompania === idPlataforma),
      adminUser: localUsers.find(u => u.idCompania === companyId && u.rol === "Administrador")
    };
  }

  class EmpresaNoEncontradaError extends Error {}

  /**
   * Cambia el estado SaaS de una empresa y avisa por correo al aprobar/suspender/reactivar. Lo usan
   * POST /api/companies/:id/estado-saas y la suspensión automática por mora (integración ERP).
   * Después pide sincronizar la empresa con el ERP (en segundo plano, nunca hace fallar el cambio).
   */
  async function cambiarEstadoSaas(companyId: number, nuevoEstado: Company["estadoSaas"]): Promise<Company> {
    let company: Company | undefined;
    let estadoAnterior: Company["estadoSaas"] | undefined;

    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT * FROM companias WHERE id_compania = ?", [companyId]);
      company = (rows as any[]).map(row => normalizeRow(row, 'id_compania'))[0];
      if (!company) throw new EmpresaNoEncontradaError("Empresa no encontrada.");
      estadoAnterior = company.estadoSaas;
      await pool.query("UPDATE companias SET estadoSaas = ? WHERE id_compania = ?", [nuevoEstado, companyId]);
      company.estadoSaas = nuevoEstado;
    } else {
      company = localCompanies.find(c => c.id === companyId);
      if (!company) throw new EmpresaNoEncontradaError("Empresa no encontrada.");
      estadoAnterior = company.estadoSaas;
      company.estadoSaas = nuevoEstado;
      localCompanies = localCompanies.map(c => c.id === companyId ? company! : c);
    }

    if (nuevoEstado === "ACTIVA" || nuevoEstado === "SUSPENDIDA") {
      try {
        const { platformCompany, platformSmtp, adminUser } = await correoPlataformaPara(companyId);
        if (platformCompany && platformSmtp && platformSmtp.activo && adminUser && adminUser.correo) {
          const rendered = renderAccountStatusEmail({
            platformCompany,
            tenantCompany: company,
            nuevoEstado,
            estadoAnterior: estadoAnterior || "PENDIENTE"
          });
          await sendMail(platformSmtp, { to: adminUser.correo, subject: rendered.subject, html: rendered.html, text: rendered.text });
        } else {
          console.log("[SaaS] Notificación de estado omitida (sin SMTP de plataforma activo o sin usuario administrador destinatario).");
        }
      } catch (mailErr: any) {
        console.error("[SaaS] Error enviando correo de notificación de estado:", mailErr.message || mailErr);
      }
    }

    // Integración con el ERP: activo = (estado ACTIVA). Reactivar abre un periodo de mora nuevo.
    if (!esCompaniaPlataforma(companyId)) {
      await erpServicio.alCambiarEstadoSaas(companyId, nuevoEstado).catch(err => console.error("[ERP] Tras cambiar el estado SaaS:", err?.message || err));
    }
    return company;
  }

  app.post("/api/companies/:id/estado-saas", requireAuth, requireSaasAdmin, async (req, res) => {
    try {
      const companyId = parseInt(req.params.id);
      const nuevoEstado = req.body.estadoSaas as Company["estadoSaas"];
      if (nuevoEstado !== "ACTIVA" && nuevoEstado !== "SUSPENDIDA" && nuevoEstado !== "PENDIENTE") {
        return res.status(400).json({ error: "estadoSaas inválido." });
      }
      // La empresa de plataforma nunca se suspende (dejaría sin acceso a la administración SaaS).
      if (esCompaniaPlataforma(companyId) && nuevoEstado !== "ACTIVA") {
        return res.status(400).json({ error: "La empresa de plataforma no se puede suspender ni dejar pendiente." });
      }
      res.json(await cambiarEstadoSaas(companyId, nuevoEstado));
    } catch (err: any) {
      if (err instanceof EmpresaNoEncontradaError) return res.status(404).json({ error: mensajeErrorPublico(err) });
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // --- Integración con el ERP ELROTECH (facturación de las suscripciones) ---
  // Reglas y cliente HTTPS en server/erpIntegracion.ts; BD, job y rutas en server/erpServicio.ts.
  const erpServicio = crearServicioErp({
    pool: () => (dbConnected && pool ? pool : null),
    leerParametros: leerParametrosSistema,
    invalidarParametros: invalidarCacheParametros,
    esCompaniaPlataforma: id => esCompaniaPlataforma(id),
    idCompaniaPlataforma,
    cifrar: encryptSecret,
    descifrar: decryptSecret,
    cambiarEstadoSaas: (id, estado) => cambiarEstadoSaas(id, estado),
    enviarAvisoMora: async (idCompania, info) => {
      if (!dbConnected || !pool) return "sin-destino";
      const [rows] = await pool.query("SELECT * FROM companias WHERE id_compania = ?", [idCompania]);
      const tenantCompany: Company | undefined = (rows as any[]).map(row => normalizeRow(row, 'id_compania'))[0];
      const { platformCompany, platformSmtp, adminUser } = await correoPlataformaPara(idCompania);
      if (!tenantCompany || !platformCompany || !platformSmtp || !platformSmtp.activo || !adminUser?.correo) return "sin-destino";
      const rendered = renderAvisoSuspensionMoraEmail({ platformCompany, tenantCompany, ...info });
      await sendMail(platformSmtp, { to: adminUser.correo, subject: rendered.subject, html: rendered.html, text: rendered.text });
      return "enviado";
    }
  });
  registrarRutasErp(app, erpServicio, { requireAuth, requireSaasAdmin, idUsuario: req => sessionOf(req).userId });
  // Programa de fidelidad (tarjeta de sellos). Comparte el limitador del calendario público (declarado más abajo;
  // se invoca solo al atender peticiones, cuando ya está inicializado).
  registrarRutasFidelidad(app, { pool: () => pool, requireAuth, excedeLimite: clave => excedeLimiteCalendario(clave) });
  // Roles por empresa con acceso por módulo (solo Administrador). Al cambiar un rol se descarta la caché de sesión
  // vigente de sus usuarios para que el cambio rija de inmediato (no a los 60 s).
  registrarRutasRoles(app, { pool: () => pool, requireAuth, invalidarUsuario: id => cacheUsuariosVigentes.invalidate(id) });

  app.get("/api/companies/:id/pagos", requireAuth, requireSaasAdmin, async (req, res) => {
    try {
      const companyId = parseInt(req.params.id);
      if (dbConnected && pool) {
        const [rows] = await pool.query("SELECT * FROM pagos_empresa WHERE idCompania = ? ORDER BY fecha DESC", [companyId]);
        res.json(rows);
      } else {
        res.json(localCompanyPayments.filter(p => p.idCompania === companyId).sort((a, b) => b.fecha.localeCompare(a.fecha)));
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/companies/:id/pagos", requireAuth, requireSaasAdmin, async (req, res) => {
    try {
      const companyId = parseInt(req.params.id);
      const p = req.body;

      if (dbConnected && pool) {
        const [result] = await pool.query(
          "INSERT INTO pagos_empresa (idCompania, fecha, monto, notas, registradoPor) VALUES (?, ?, ?, ?, ?)",
          [companyId, p.fecha, parseFloat(p.monto), p.notas || null, p.registradoPor || null]
        );
        p.id = (result as any).insertId;
        p.idCompania = companyId;

        if (p.montoMensual != null || p.proximoVencimiento != null) {
          await pool.query(
            "UPDATE companias SET montoMensual = COALESCE(?, montoMensual), proximoVencimiento = COALESCE(?, proximoVencimiento) WHERE id_compania = ?",
            [p.montoMensual != null ? parseFloat(p.montoMensual) : null, p.proximoVencimiento || null, companyId]
          );
          // La cuota la factura el ERP: si cambió, se le envía (en segundo plano).
          if (p.montoMensual != null) erpServicio.solicitarSincronizacion(companyId);
        }
      } else {
        p.id = Math.max(0, ...localCompanyPayments.map(item => item.id)) + 1;
        p.idCompania = companyId;
        localCompanyPayments.push(p);

        if (p.montoMensual != null || p.proximoVencimiento != null) {
          localCompanies = localCompanies.map(c => c.id === companyId
            ? { ...c, montoMensual: p.montoMensual != null ? p.montoMensual : c.montoMensual, proximoVencimiento: p.proximoVencimiento || c.proximoVencimiento }
            : c);
        }
      }

      res.json(p);
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // 2. Users
  app.get("/api/users", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      if (dbConnected && pool) {
        const [rows] = isSaasAdmin(session)
          ? await pool.query("SELECT * FROM usuarios")
          : await pool.query("SELECT * FROM usuarios WHERE idCompania = ?", [session.idCompania]);
        res.json((rows as any[]).map(row => normalizeRow(row, 'id_usuario')).map(sanitizeUser));
      } else {
        res.json((isSaasAdmin(session) ? localUsers : localUsers.filter(u => u.idCompania === session.idCompania)).map(sanitizeUser));
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/users", async (req, res) => {
    try {
      const u = req.body;
      // id 0 o ausente = usuario nuevo (el id lo asigna el motor); así el resto de la ruta lo trata como alta.
      if (u && !Number(u.id)) delete u.id;
      // Invalida la caché de sesión vigente del usuario editado (rol/activo pudieron cambiar).
      const idUsuarioEditado = parseInt(u?.id);
      if (Number.isFinite(idUsuarioEditado)) {
        res.on("finish", () => cacheUsuariosVigentes.invalidate(idUsuarioEditado));
        cacheUsuariosVigentes.invalidate(idUsuarioEditado);
      }
      const sessionUsuarios = getSession(req);
      // Solo el SaaS admin (o el alta pública de la primera empresa, sin sesión) elige la empresa
      // desde el body. Con sesión de empresa, el idCompania es SIEMPRE el de la sesión: así un
      // administrador no puede mover ni crear usuarios en otra empresa.
      const idCompania = sessionUsuarios && !isSaasAdmin(sessionUsuarios)
        ? sessionUsuarios.idCompania
        : parseInt(u.idCompania);
      u.idCompania = idCompania;
      // Quien puede cambiar rol/activo: SaaS admin o Administrador de esta empresa.
      const esAdminDeEmpresa = !!sessionUsuarios && (
        isSaasAdmin(sessionUsuarios) ||
        (sessionUsuarios.idCompania === idCompania && sessionUsuarios.rol === "Administrador")
      );

      // En producción sin BD no se opera sobre los datos locales de demostración.
      if (!(dbConnected && pool) && process.env.NODE_ENV === "production") {
        return res.status(503).json({ error: "El servicio no está disponible en este momento. Intente de nuevo en unos minutos." });
      }

      let totalUsuariosCompania = 0;
      let maxUsuarios = 5;
      let empresaExiste = false;
      let estadoSaasEmpresa: string | undefined;
      if (dbConnected && pool) {
        const [companyRows] = await pool.query("SELECT maxUsuarios, estadoSaas FROM companias WHERE id_compania = ?", [idCompania]);
        const companyRow = (companyRows as any[])[0];
        if (companyRow) {
          maxUsuarios = companyRow.maxUsuarios;
          empresaExiste = true;
          estadoSaasEmpresa = companyRow.estadoSaas;
        }
        const [countRows] = await pool.query("SELECT COUNT(*) as count FROM usuarios WHERE idCompania = ?", [idCompania]);
        totalUsuariosCompania = (countRows as any)[0].count;
      } else {
        const company = localCompanies.find(c => c.id === idCompania);
        if (company) {
          maxUsuarios = company.maxUsuarios;
          empresaExiste = true;
          estadoSaasEmpresa = company.estadoSaas;
        }
        totalUsuariosCompania = localUsers.filter(item => item.idCompania === idCompania).length;
      }

      // Sin sesión solo se permite el alta del administrador fundador de una empresa recién
      // autorregistrada: debe existir y seguir PENDIENTE (así nace en POST /api/companies).
      if (!sessionUsuarios && (!empresaExiste || estadoSaasEmpresa !== "PENDIENTE")) {
        return res.status(403).json({ error: "No autorizado." });
      }

      // Editing an existing user, or adding staff to a company that already has at least one
      // user, requires auth (that company's own Administrador, the user themself, or the SaaS
      // admin). Creating the very first user of a brand-new company stays open — that's the
      // public self-registration flow's founding admin (see POST /api/companies immediately
      // before it, in the same flow).
      if (u.id || totalUsuariosCompania > 0) {
        const session = sessionUsuarios;
        const authorized = !!session && (
          isSaasAdmin(session) ||
          (u.id && session.userId === parseInt(u.id)) ||
          (session.idCompania === idCompania && session.rol === "Administrador")
        );
        if (!authorized) {
          return res.status(403).json({ error: "No autorizado." });
        }
      }

      // Nombre obligatorio y recortado (la columna usuarios.nombre es VARCHAR(150)).
      u.nombre = typeof u.nombre === "string" ? u.nombre.trim() : "";
      if (!u.nombre) return res.status(400).json({ error: "El nombre del usuario es obligatorio." });
      if (u.nombre.length > 150) return res.status(400).json({ error: "El nombre no puede superar 150 caracteres." });

      // El rol solo se toma del body al crear o cuando edita un administrador; en la auto-edición
      // de un no administrador se ignora (más abajo), pero cuando se usa debe ser un rol válido.
      // Con idRol (rol propio de la empresa) el rol base sale de ese rol y `rol` del body se ignora.
      const idRolPedido = esAdminDeEmpresa ? interpretarIdRol(u.idRol) : interpretarIdRol(undefined);
      if ((!u.id || esAdminDeEmpresa) && !(esAdminDeEmpresa && idRolPedido.tipo === "rol") && !ROLES_USUARIO.includes(u.rol)) {
        return res.status(400).json({ error: "Rol no válido." });
      }
      // Un no administrador nunca crea usuarios ni cae al INSERT con un id suyo: evita escalar
      // privilegios creando una fila nueva con el rol que él elija.
      if (u.id && !esAdminDeEmpresa && !(sessionUsuarios && sessionUsuarios.userId === parseInt(u.id))) {
        return res.status(403).json({ error: "No autorizado." });
      }

      if (!u.id) {
        // Solo se valida el límite al CREAR un usuario nuevo, no al editar uno existente.
        const activosActuales = dbConnected && pool
          ? ((await pool.query("SELECT COUNT(*) as count FROM usuarios WHERE idCompania = ? AND activo = 1", [idCompania]))[0] as any)[0].count
          : localUsers.filter(item => item.idCompania === idCompania && item.activo).length;

        if (activosActuales >= maxUsuarios) {
          return res.status(400).json({ error: `Límite de usuarios alcanzado (máximo ${maxUsuarios}).` });
        }

        // El usuario de login es global (POST /api/login lo busca sin acotar por empresa), así
        // que debe ser único en todo el sistema, no solo dentro de esta empresa.
        const usuarioNormalizado = String(u.usuario || "").trim().toLowerCase();
        const yaExiste = dbConnected && pool
          ? ((await pool.query("SELECT id_usuario FROM usuarios WHERE LOWER(usuario) = ?", [usuarioNormalizado]))[0] as any).length > 0
          : localUsers.some(item => item.usuario.trim().toLowerCase() === usuarioNormalizado);
        if (yaExiste) {
          return res.status(400).json({ error: "El nombre de usuario ya se encuentra registrado." });
        }
      } else if (esAdminDeEmpresa) {
        // Un administrador puede cambiar el usuario de acceso de un usuario existente: nunca vacío y,
        // como el login es global, único en todo el sistema (excluyendo al propio usuario).
        const usuarioNormalizado = String(u.usuario || "").trim().toLowerCase();
        if (!usuarioNormalizado) return res.status(400).json({ error: "El nombre de usuario es obligatorio." });
        const idPropio = Number(u.id);
        const yaExiste = dbConnected && pool
          ? ((await pool.query("SELECT id_usuario FROM usuarios WHERE LOWER(usuario) = ? AND id_usuario <> ?", [usuarioNormalizado, idPropio]))[0] as any).length > 0
          : localUsers.some(item => item.id !== idPropio && item.usuario.trim().toLowerCase() === usuarioNormalizado);
        if (yaExiste) {
          return res.status(400).json({ error: "El nombre de usuario ya se encuentra registrado." });
        }
        u.usuario = String(u.usuario).trim();
      }

      // La contraseña PROPIA solo se cambia con POST /api/me/contrasena, que exige la actual. Antes
      // esta ruta aceptaba una nueva sin verificar nada: con una sesión abierta (equipo ajeno o
      // robado) cualquiera podía cambiarla y adueñarse de la cuenta.
      const esAutoEdicion = !!u.id && !!sessionUsuarios && Number(u.id) === sessionUsuarios.userId;
      if (esAutoEdicion && u.contrasena && String(u.contrasena).trim()) {
        return res.status(400).json({ error: "Para cambiar su contraseña use Mi perfil → Cambiar contraseña." });
      }
      // Si un administrador asigna la contraseña de OTRO usuario, se cierran las sesiones abiertas
      // de ese usuario (sube su versión de sesión).
      const cambiaContrasenaAjena = !esAutoEdicion && !!u.id && !!(u.contrasena && String(u.contrasena).trim());

      // El cliente nunca fija la marca de contraseña temporal ni la versión de sesión: las manejan
      // solo los flujos de contraseña del servidor (en el alta local no existen; en la edición se
      // conservan las de `existing`).
      delete u.debeCambiarContrasena;
      delete u.sesionVersion;

      // Especialidad del profesional: solo un Administrador la fija o cambia (undefined = conservar la
      // guardada). Debe ser una de las de la clínica; el Contador no atiende citas, así que no lleva.
      let especialidadUsuario: string | null | undefined = undefined;
      if (esAdminDeEmpresa && u.especialidad !== undefined) {
        const solicitada = normalizarEspecialidad(u.especialidad);
        if (solicitada) {
          const listaClinica = (await fetchCompanyById(idCompania))?.especialidades ?? [];
          if (!listaClinica.includes(solicitada)) {
            return res.status(400).json({ error: "La especialidad no es válida para esta clínica." });
          }
        }
        especialidadUsuario = solicitada;
      }
      const usuarioConEspecialidad = await columnaExiste("usuarios", "especialidad");
      // Roles propios (migración 2026-12-12-roles-modulos): sin la columna o sin base de datos solo existe el rol base.
      const usuarioConIdRol = await columnaExiste("usuarios", "idRol");
      if (idRolPedido.tipo === "rol" && !(dbConnected && pool && usuarioConIdRol)) {
        return res.status(503).json({ error: "Los roles propios requieren la base de datos con la migración de roles aplicada." });
      }
      const rolSolicitado: string | undefined = typeof u.rol === "string" ? u.rol : undefined;

      if (dbConnected && pool) {
        // Todo en una transacción: el rol propio se valida con un bloqueo compartido de su fila (DELETE /api/roles/:id
        // la bloquea, así no se borra entre la validación y la escritura) y los administradores activos se bloquean
        // para que dos cambios simultáneos no dejen la empresa sin ninguno.
        const conn = await pool.getConnection();
        let respuesta: { status: number; body: any } = { status: 500, body: { error: "No se pudo guardar el usuario." } };
        try {
          await conn.beginTransaction();
          respuesta = await (async (): Promise<{ status: number; body: any }> => {
            if (u.id) {
              // Primero los administradores activos (siempre en el mismo orden) y luego al usuario: sin ciclos de bloqueo.
              const idsAdmins = esAdminDeEmpresa ? await bloquearAdministradoresActivos(conn, idCompania) : [];
              // Scoped by idCompania too: un id que no es de esta empresa nunca sobrescribe a un usuario ajeno
              // ni se convierte en INSERT (el alta manda id 0).
              const [exists] = await conn.query("SELECT * FROM usuarios WHERE id_usuario = ? AND idCompania = ? FOR UPDATE", [u.id, idCompania]);
              const existingRow = (exists as any[])[0];
              if (!existingRow && !esAdminDeEmpresa) {
                // Auto-edición de un no administrador sin fila vigente: nunca se convierte en INSERT.
                return { status: 403, body: { error: "No autorizado." } };
              }
              if (!existingRow) return { status: 404, body: { error: "Usuario no encontrado." } };
              // Un no administrador (auto-edición desde Mi perfil) conserva lo que ya tiene en la
              // base para rol, empresa, estado y usuario de acceso; el body no puede cambiarlos.
              const idCompaniaFinal = esAdminDeEmpresa ? idCompania : existingRow.idCompania;
              const rolResuelto = esAdminDeEmpresa && idRolPedido.tipo === "rol"
                ? await resolverRolDeUsuario(conn, Number(idCompaniaFinal), idRolPedido.id, true)
                : null;
              // Rol base e idRol finales: solo un administrador los cambia; sin idRol en el body se conserva el actual
              // (salvo que el rol base cambie, entonces ya no corresponde y pasa a NULL).
              const decisionRol = decidirRolUsuario({
                esAdmin: esAdminDeEmpresa,
                existente: { rol: existingRow.rol, idRol: existingRow.idRol == null ? null : Number(existingRow.idRol), idCompania: Number(existingRow.idCompania) },
                idCompaniaFinal: Number(idCompaniaFinal),
                rolSolicitado, idRol: idRolPedido, rolResuelto
              });
              if (decisionRol.ok === false) return { status: 400, body: { error: decisionRol.error } };
              const rolFinal = decisionRol.rol;
              const activoFinal = esAdminDeEmpresa ? (u.activo ? 1 : 0) : (existingRow.activo ? 1 : 0);
              const usuarioFinal = esAdminDeEmpresa ? u.usuario : existingRow.usuario;
              // Una empresa nunca se queda sin Administrador activo (quitar el rol o desactivar al último).
              const ultimo = decidirUltimoAdministrador({
                existente: { rol: existingRow.rol, activo: !usuarioInactivo(existingRow), idCompania: Number(existingRow.idCompania) },
                nuevo: { rol: rolFinal, activo: !!activoFinal, idCompania: Number(idCompaniaFinal) },
                otrosAdministradoresActivos: otrosAdministradores(idsAdmins, Number(existingRow.id_usuario))
              });
              if (!ultimo.permitido) return { status: 400, body: { error: ultimo.error } };
              // Un `contrasena` vacío significa "no está cambiando la contraseña" (el cliente ya
              // no recibe hashes de contraseña en ninguna respuesta, así que un guardado que solo
              // cambia p.ej. `activo` llega sin este campo) — se conserva el hash existente en ese
              // caso en vez de sobreescribirlo con un valor vacío.
              const contrasenaFinal = u.contrasena && String(u.contrasena).trim()
                ? hashPassword(String(u.contrasena).trim())
                : existingRow.contrasena;
              const especialidadFinal: string | null = rolFinal === "Contador"
                ? null
                : (especialidadUsuario !== undefined ? especialidadUsuario : normalizarEspecialidad(existingRow.especialidad));
              const trasladoDefectoEdicion = (await configReservaDeCompania(idCompaniaFinal)).maxTiempoTrasladoDefectoMin;
              await conn.query(
                `UPDATE usuarios SET idCompania = ?, nombre = ?, usuario = ?, correo = ?, contrasena = ?, rol = ?, activo = ?, ubicacionDireccion = ?, ubicacionLat = ?, ubicacionLng = ?, maxTiempoTrasladoMinutos = ?, sesionVersion = sesionVersion + ?${usuarioConEspecialidad ? ", especialidad = ?" : ""}${usuarioConIdRol ? ", idRol = ?" : ""} WHERE id_usuario = ?`,
                [idCompaniaFinal, u.nombre, usuarioFinal, u.correo, contrasenaFinal, rolFinal, activoFinal, u.ubicacionDireccion || null, u.ubicacionLat != null ? parseFloat(u.ubicacionLat) : null, u.ubicacionLng != null ? parseFloat(u.ubicacionLng) : null, u.maxTiempoTrasladoMinutos || trasladoDefectoEdicion, cambiaContrasenaAjena ? 1 : 0, ...(usuarioConEspecialidad ? [especialidadFinal] : []), ...(usuarioConIdRol ? [decisionRol.idRol] : []), u.id]
              );
              const { contrasena, ...safeUser } = u;
              return { status: 200, body: { ...safeUser, idCompania: idCompaniaFinal, rol: rolFinal, idRol: usuarioConIdRol ? decisionRol.idRol : null, activo: !!activoFinal, usuario: usuarioFinal, especialidad: especialidadFinal } };
            }
            // Alta. Quien la hace es un administrador o el registro público de la primera empresa (siempre rol base).
            const rolResueltoAlta = idRolPedido.tipo === "rol"
              ? await resolverRolDeUsuario(conn, idCompania, idRolPedido.id, true)
              : null;
            const decisionAlta = decidirRolUsuario({
              esAdmin: true, existente: null, idCompaniaFinal: idCompania, rolSolicitado, idRol: idRolPedido, rolResuelto: rolResueltoAlta
            });
            if (decisionAlta.ok === false) return { status: 400, body: { error: decisionAlta.error } };
            const contrasenaNueva = hashPassword(String(u.contrasena || "").trim());
            const especialidadNueva: string | null = decisionAlta.rol === "Contador" ? null : (especialidadUsuario ?? null);
            const trasladoDefectoAlta = (await configReservaDeCompania(parseInt(u.idCompania))).maxTiempoTrasladoDefectoMin;
            const [result] = await conn.query(
              `INSERT INTO usuarios (idCompania, nombre, usuario, correo, contrasena, rol, activo, ubicacionDireccion, ubicacionLat, ubicacionLng, maxTiempoTrasladoMinutos${usuarioConEspecialidad ? ", especialidad" : ""}${usuarioConIdRol ? ", idRol" : ""}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?${usuarioConEspecialidad ? ", ?" : ""}${usuarioConIdRol ? ", ?" : ""})`,
              [parseInt(u.idCompania), u.nombre, u.usuario, u.correo, contrasenaNueva, decisionAlta.rol, u.activo === false ? 0 : 1, u.ubicacionDireccion || null, u.ubicacionLat != null ? parseFloat(u.ubicacionLat) : null, u.ubicacionLng != null ? parseFloat(u.ubicacionLng) : null, u.maxTiempoTrasladoMinutos || trasladoDefectoAlta, ...(usuarioConEspecialidad ? [especialidadNueva] : []), ...(usuarioConIdRol ? [decisionAlta.idRol] : [])]
            );
            u.id = (result as any).insertId;
            u.rol = decisionAlta.rol;
            u.idRol = usuarioConIdRol ? decisionAlta.idRol : null;
            u.especialidad = especialidadNueva;
            u.activo = u.activo === false ? false : true;
            const { contrasena, ...safeUser } = u;
            return { status: 200, body: safeUser };
          })();
          if (respuesta.status < 400) await conn.commit();
          else await conn.rollback();
        } catch (errTransaccion) {
          await conn.rollback().catch(() => {});
          throw errTransaccion;
        } finally {
          conn.release();
        }
        res.status(respuesta.status).json(respuesta.body);
      } else {
        if (u.id) {
          const existing = localUsers.find(item => item.id === u.id && item.idCompania === idCompania);
          if (!existing) {
            return res.status(403).json({ error: "No autorizado." });
          }
          // Sin base de datos no hay roles propios (idRol siempre null); sí rige no dejar la empresa sin Administrador activo.
          const decisionRolLocal = decidirRolUsuario({
            esAdmin: esAdminDeEmpresa, existente: { rol: existing.rol, idRol: null, idCompania: existing.idCompania },
            idCompaniaFinal: idCompania, rolSolicitado, idRol: idRolPedido, rolResuelto: null
          });
          if (decisionRolLocal.ok === false) return res.status(400).json({ error: decisionRolLocal.error });
          const ultimoLocal = decidirUltimoAdministrador({
            existente: { rol: existing.rol, activo: !usuarioInactivo(existing), idCompania: existing.idCompania },
            nuevo: { rol: decisionRolLocal.rol, activo: esAdminDeEmpresa ? !!u.activo : !usuarioInactivo(existing), idCompania: idCompania },
            otrosAdministradoresActivos: localUsers.filter(x => x.idCompania === idCompania && x.rol === "Administrador" && !usuarioInactivo(x) && x.id !== existing.id).length
          });
          if (!ultimoLocal.permitido) return res.status(400).json({ error: ultimoLocal.error });
          const merged = {
            ...u,
            // Misma regla que en MySQL: un no administrador no cambia rol, empresa, estado ni usuario.
            ...(esAdminDeEmpresa ? {} : { rol: existing.rol, idCompania: existing.idCompania, activo: existing.activo, usuario: existing.usuario }),
            rol: decisionRolLocal.rol,
            idRol: null,
            // Estos dos los fija solo el servidor: se conservan los de `existing`, nunca los del body.
            debeCambiarContrasena: (existing as any).debeCambiarContrasena,
            sesionVersion: (existing as any).sesionVersion,
            especialidad: especialidadUsuario !== undefined ? especialidadUsuario : (existing.especialidad ?? null),
            contrasena: u.contrasena && String(u.contrasena).trim() ? hashPassword(String(u.contrasena).trim()) : existing?.contrasena
          };
          localUsers = localUsers.map(item => item.id === u.id ? merged : item);
          const { contrasena, ...safeUser } = merged;
          return res.json(safeUser);
        } else {
          u.id = Math.max(0, ...localUsers.map(item => item.id)) + 1;
          u.idRol = null;
          u.especialidad = u.rol === "Contador" ? null : (especialidadUsuario ?? null);
          u.activo = u.activo === false ? false : true;
          u.contrasena = hashPassword(String(u.contrasena || "").trim());
          localUsers.push(u);
        }
        const { contrasena, ...safeUser } = u;
        res.json(safeUser);
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // 3. Patients
  app.get("/api/patients", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      if (dbConnected && pool) {
        const [rows] = await pool.query("SELECT * FROM pacientes WHERE idCompania = ? AND activo = 1", [session.idCompania]);
        const formatted = (rows as any[]).map(row => {
          const norm = normalizeRow(row, 'id_paciente');
          return {
            ...norm,
            diabetes: !!norm.diabetes,
            hipertension: !!norm.hipertension,
            gastritis: !!norm.gastritis,
            estrenimiento: !!norm.estrenimiento
          };
        });
        res.json(formatted);
      } else {
        res.json(localPatients.filter(p => p.idCompania === session.idCompania && p.activo !== false));
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/patients", requireAuth, async (req, res) => {
    try {
      const p = req.body;
      p.idCompania = sessionOf(req).idCompania;
      // Entero válido o null (nunca NaN): edad y ubicación pueden venir vacías.
      const enteroONull = (v: any): number | null => {
        const n = parseInt(v, 10);
        return Number.isFinite(n) ? n : null;
      };
      const fechaNacimientoDb = p.fechaNacimiento || null;
      const edadDb = enteroONull(p.edad);
      const provinciaDb = enteroONull(p.provinciaId);
      const cantonDb = enteroONull(p.cantonId);
      const distritoDb = enteroONull(p.distritoId);
      // Actividad económica del cliente (para facturarle): formato 8610.0 o null. Si el cliente no la envía
      // (undefined) se conserva la guardada; si viene vacía/null se borra.
      const actividadEnviada = p.codigoActividad !== undefined;
      const actividadDb = normalizarCodigoActividadReceptor(p.codigoActividad);
      if (actividadEnviada) p.codigoActividad = actividadDb;

      // El texto de los mensajes sigue al perfil: «paciente» o «cliente» (Legal).
      const termino = terminoPersona(await perfilDeEmpresa(p.idCompania)).minuscula;
      if (!String(p.nombreCompleto ?? "").trim()) return res.status(400).json({ error: `El nombre del ${termino} es obligatorio.` });
      p.nombreCompleto = String(p.nombreCompleto).trim();

      // Registro guardado (de esta empresa) al editar: sirve para la salvaguarda de abajo.
      // id 0 o ausente = paciente nuevo (el id lo asigna el servidor); un id > 0 debe ser de esta empresa
      // (si no, 404: nunca se convierte en INSERT ni toca registros ajenos).
      const idPaciente = Number(p.id) || 0;
      let guardado: any;
      if (idPaciente > 0) {
        if (dbConnected && pool) {
          const [g] = await pool.query("SELECT tipoIdentificacion, identificacion, activo FROM pacientes WHERE id_paciente = ? AND idCompania = ?", [idPaciente, p.idCompania]);
          guardado = (g as any[])[0];
        } else {
          guardado = localPatients.find(x => x.id === idPaciente && x.idCompania === p.idCompania);
        }
        if (!guardado) return res.status(404).json({ error: "Paciente no encontrado." });
        // Un expediente eliminado (activo = 0) no se toca ni se resucita desde un formulario abierto.
        if (guardado.activo === false || (guardado.activo != null && Number(guardado.activo) === 0)) {
          return res.status(409).json({ error: "Este expediente fue eliminado; recargue la página." });
        }
        p.id = idPaciente;
      } else {
        delete p.id;
      }
      // Salvaguarda: si la identificación y el tipo no cambiaron, no se revalida ni se busca duplicado y se
      // conserva el valor guardado tal cual: los registros anteriores (formatos viejos, duplicados) deben
      // seguir pudiéndose guardar.
      const identificacionSinCambio = !!guardado
        && normalizarIdentificacion(guardado.identificacion) === normalizarIdentificacion(p.identificacion)
        // Registros viejos sin tipo guardado: el formulario envía '01' por defecto, no cuenta como cambio.
        && (!guardado.tipoIdentificacion || String(guardado.tipoIdentificacion) === String(p.tipoIdentificacion ?? ""));
      if (identificacionSinCambio) p.identificacion = guardado.identificacion;

      // Identificación: vacía es válida (no todo cliente se factura). Si viene, se valida según su tipo
      // y no puede repetirse en otro cliente activo de la empresa.
      const identificacionTexto = identificacionSinCambio ? "" : String(p.identificacion ?? "").trim();
      if (identificacionTexto) {
        if (esTipoIdentificacion(p.tipoIdentificacion)) {
          const errId = errorIdentificacion(p.tipoIdentificacion, identificacionTexto);
          if (errId) return res.status(400).json({ error: errId });
          p.identificacion = soloDigitosIdentificacion(identificacionTexto);
        } else if (p.tipoIdentificacion === "EXT") {
          // Extranjero sin identificación costarricense: no hay formato oficial, solo caracteres seguros.
          if (!/^[A-Za-z0-9]{1,20}$/.test(identificacionTexto)) {
            return res.status(400).json({ error: "La identificación de un extranjero solo lleva letras y números (máximo 20)." });
          }
          p.identificacion = identificacionTexto;
        } else {
          p.identificacion = identificacionTexto;
        }
        const idNormalizada = normalizarIdentificacion(p.identificacion);
        const idPropio = idPaciente;
        let duplicado: string | undefined;
        if (!idNormalizada) {
          // Solo guiones o espacios: no es una identificación real, no se busca duplicado (coincidiría con clientes sin cédula).
        } else if (dbConnected && pool) {
          const [dup] = await pool.query(
            `SELECT nombreCompleto FROM pacientes WHERE idCompania = ? AND activo = 1 AND id_paciente <> ? AND ${SQL_IDENTIFICACION_NORMALIZADA} = ? ORDER BY id_paciente LIMIT 1`,
            [p.idCompania, idPropio, idNormalizada]
          );
          duplicado = (dup as any[])[0]?.nombreCompleto;
        } else {
          duplicado = localPatients.find(x => x.idCompania === p.idCompania && x.activo !== false && x.id !== idPropio
            && normalizarIdentificacion(x.identificacion) === idNormalizada)?.nombreCompleto;
        }
        if (duplicado !== undefined) return res.status(409).json({ error: `Ya existe un ${termino} activo con esa identificación: ${duplicado}.` });
      }

      if (dbConnected && pool) {
        if (idPaciente > 0) {
          // La existencia en esta empresa y el estado activo ya se verificaron arriba.
          await pool.query(
            "UPDATE pacientes SET idCompania = ?, nombreCompleto = ?, fechaNacimiento = ?, edad = ?, sexo = ?, ocupacion = ?, correoElectronico = ?, situacionVivienda = ?, tipoIdentificacion = ?, identificacion = ?, telefono = ?, provinciaId = ?, cantonId = ?, distritoId = ?, otrasSenas = ?, diabetes = ?, hipertension = ?, gastritis = ?, estrenimiento = ?, alergiasAlimentarias = ?, fracturas = ?, esguinces = ?, cirugiasOrtopedicas = ?, actividadFisica = ?" + (actividadEnviada ? ", codigoActividad = ?" : "") + " WHERE id_paciente = ? AND idCompania = ?",
            [
              parseInt(p.idCompania), p.nombreCompleto, fechaNacimientoDb, edadDb, p.sexo || null, p.ocupacion, p.correoElectronico, p.situacionVivienda, p.tipoIdentificacion, p.identificacion, p.telefono, provinciaDb, cantonDb, distritoDb, p.otrasSenas, p.diabetes ? 1 : 0, p.hipertension ? 1 : 0, p.gastritis ? 1 : 0, p.estrenimiento ? 1 : 0, p.alergiasAlimentarias, p.fracturas, p.esguinces, p.cirugiasOrtopedicas, p.actividadFisica,
              ...(actividadEnviada ? [actividadDb] : []),
              idPaciente, p.idCompania
            ]
          );
          return res.json(p);
        }
        const [result] = await pool.query(
          "INSERT INTO pacientes (idCompania, nombreCompleto, fechaNacimiento, edad, sexo, ocupacion, correoElectronico, situacionVivienda, tipoIdentificacion, identificacion, telefono, provinciaId, cantonId, distritoId, otrasSenas, diabetes, hipertension, gastritis, estrenimiento, alergiasAlimentarias, fracturas, esguinces, cirugiasOrtopedicas, actividadFisica, codigoActividad) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          [
            parseInt(p.idCompania), p.nombreCompleto, fechaNacimientoDb, edadDb, p.sexo || null, p.ocupacion, p.correoElectronico, p.situacionVivienda, p.tipoIdentificacion, p.identificacion, p.telefono, provinciaDb, cantonDb, distritoDb, p.otrasSenas, p.diabetes ? 1 : 0, p.hipertension ? 1 : 0, p.gastritis ? 1 : 0, p.estrenimiento ? 1 : 0, p.alergiasAlimentarias, p.fracturas, p.esguinces, p.cirugiasOrtopedicas, p.actividadFisica, actividadDb
          ]
        );
        p.id = (result as any).insertId;
        res.json(p);
      } else {
        if (idPaciente > 0) {
          localPatients = localPatients.map(item => {
            if (item.id !== idPaciente) return item;
            if (!actividadEnviada) p.codigoActividad = item.codigoActividad ?? null;
            return p;
          });
        } else {
          p.id = Math.max(0, ...localPatients.map(item => item.id)) + 1;
          localPatients.push(p);
        }
        res.json(p);
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Soft-delete: nunca se borra la fila (conserva el historial de consultas/facturas
  // enlazadas al paciente) — solo se marca activo = 0 y GET /api/patients deja de listarlo.
  app.delete("/api/patients/:id", requireAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const idCompania = sessionOf(req).idCompania;
      const MENSAJE_CASOS_ABIERTOS = "Tiene casos abiertos; ciérrelos antes de eliminarlo.";
      if (dbConnected && pool) {
        const [casosAbiertos] = await pool.query("SELECT 1 FROM casos_legales WHERE idPaciente = ? AND idCompania = ? AND estado = 'ABIERTO' LIMIT 1", [id, idCompania]);
        if ((casosAbiertos as any[]).length > 0) return res.status(409).json({ error: MENSAJE_CASOS_ABIERTOS });
        const [result] = await pool.query(
          "UPDATE pacientes SET activo = 0 WHERE id_paciente = ? AND idCompania = ?",
          [id, idCompania]
        );
        if ((result as any).affectedRows === 0) {
          return res.status(404).json({ error: "Paciente no encontrado." });
        }
        res.json({ success: true });
      } else {
        const idx = localPatients.findIndex(p => p.id === id && p.idCompania === idCompania);
        if (idx === -1) return res.status(404).json({ error: "Paciente no encontrado." });
        if (localCasos.some(c => c.idPaciente === id && c.idCompania === idCompania && c.estado === "ABIERTO")) return res.status(409).json({ error: MENSAJE_CASOS_ABIERTOS });
        localPatients[idx] = { ...localPatients[idx], activo: false };
        res.json({ success: true });
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // 4. Consultations
  app.get("/api/consultations", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      if (dbConnected && pool) {
        const [rows] = await pool.query(
          `SELECT ${CONSULTA_EVAL_SELECT} FROM consultas c ${CONSULTA_EVAL_JOIN} WHERE c.idCompania = ? AND c.activo = 1`,
          [session.idCompania]
        );
        const formatted = (rows as any[]).map(row => {
          const norm = normalizeRow(row, 'id_consulta');
          const evaluaciones = reconstruirEvaluaciones(row);
          return {
            ...norm,
            // `norm.estado` es la columna legada tinyint(1) de ConsultorioDB_schema.sql (sin
            // relación con esto) — se pisa explícitamente con la columna real estadoConsulta.
            estado: norm.estadoConsulta,
            ...evaluaciones
          };
        });
        res.json(formatted);
      } else {
        res.json(localConsultations.filter(c => c.idCompania === session.idCompania && c.activo !== false));
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/consultations", requireAuth, async (req, res) => {
    try {
      const con = req.body;
      con.idCompania = sessionOf(req).idCompania;
      // null/''/no numérico -> NULL en SQL (evita NaN)
      const numeroONull = (v: any, entero: boolean) => {
        if (v === null || v === undefined || v === '') return null;
        const n = entero ? parseInt(v) : parseFloat(v);
        return Number.isNaN(n) ? null : n;
      };
      if (con.dieta?.macros) {
        const m = con.dieta.macros;
        const pctValores = [m.carbohidratosPct, m.proteinasPct, m.grasasPct];
        if (pctValores.some(v => v != null && (v < 0 || v > 100))) {
          return res.status(400).json({ error: "Cada porcentaje de macronutrientes debe estar entre 0 y 100." });
        }
        if (pctValores.every(v => v != null) && pctValores.reduce((s, v) => s + (v as number), 0) !== 100) {
          return res.status(400).json({ error: "Carbohidratos + proteínas + grasas deben sumar 100% cuando los tres tienen valor." });
        }
      }
      // La especialidad de la consulta debe ser una de las que ofrece la clínica (sin lista, no se valida).
      const tipoConsulta = normalizarEspecialidad(con.tipo);
      if (tipoConsulta) {
        const listaEspecialidades = (await fetchCompanyById(con.idCompania))?.especialidades ?? [];
        if (listaEspecialidades.length > 0 && !listaEspecialidades.includes(tipoConsulta)) {
          return res.status(400).json({ error: "La especialidad de la consulta no es válida para esta clínica." });
        }
      }
      if (dbConnected && pool) {
        const connection = await pool.getConnection();
        try {
          await connection.beginTransaction();
          if (con.id) {
            // Scoped by idCompania too — see comment on the equivalent usuarios check above.
            const [exists] = await connection.query("SELECT id_consulta FROM consultas WHERE id_consulta = ? AND idCompania = ?", [con.id, parseInt(con.idCompania)]);
            if ((exists as any).length > 0) {
              await connection.query(
                "UPDATE consultas SET idPaciente = ?, idCompania = ?, fecha = ?, tipo = ?, motivo = ?, horasSueno = ?, compromiso = ?, anotacionesGenerales = ?, estadoConsulta = ? WHERE id_consulta = ?",
                [
                  parseInt(con.idPaciente), parseInt(con.idCompania), con.fecha, con.tipo, con.motivo, numeroONull(con.horasSueno, false), numeroONull(con.compromiso, true), con.anotacionesGenerales,
                  con.estado || 'ABIERTA',
                  con.id
                ]
              );
              await guardarEvaluacionesConsulta(connection, con.id, con);
              await connection.commit();
              return res.json(con);
            }
          }
          const [result] = await connection.query(
            "INSERT INTO consultas (idPaciente, idCompania, fecha, tipo, motivo, horasSueno, compromiso, anotacionesGenerales, estadoConsulta) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [
              parseInt(con.idPaciente), parseInt(con.idCompania), con.fecha, con.tipo, con.motivo, numeroONull(con.horasSueno, false), numeroONull(con.compromiso, true), con.anotacionesGenerales,
              con.estado || 'ABIERTA'
            ]
          );
          con.id = (result as any).insertId;
          await guardarEvaluacionesConsulta(connection, con.id, con);
          await connection.commit();
          res.json(con);
        } catch (err) {
          await connection.rollback();
          throw err;
        } finally {
          connection.release();
        }
      } else {
        if (con.id) {
          localConsultations = localConsultations.map(item => item.id === con.id ? con : item);
        } else {
          con.id = Math.max(0, ...localConsultations.map(item => item.id)) + 1;
          localConsultations.push(con);
        }
        res.json(con);
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/consultations/:id/estado", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      const id = parseInt(req.params.id);
      const estado = req.body.estado;
      if (estado !== 'ABIERTA' && estado !== 'CERRADA') {
        return res.status(400).json({ error: "Estado inválido. Use 'ABIERTA' o 'CERRADA'." });
      }
      if (dbConnected && pool) {
        const [result] = await pool.query(
          "UPDATE consultas SET estadoConsulta = ? WHERE id_consulta = ? AND idCompania = ?",
          [estado, id, session.idCompania]
        );
        if ((result as any).affectedRows === 0) {
          return res.status(404).json({ error: "Consulta no encontrada." });
        }
        const [rows] = await pool.query(`SELECT ${CONSULTA_EVAL_SELECT} FROM consultas c ${CONSULTA_EVAL_JOIN} WHERE c.id_consulta = ?`, [id]);
        const row = (rows as any[])[0];
        if (!row) return res.status(404).json({ error: "Consulta no encontrada." });
        const norm = normalizeRow(row, 'id_consulta');
        const evaluaciones = reconstruirEvaluaciones(row);
        res.json({
          ...norm,
          // `norm.estado` es la columna legada tinyint(1) de ConsultorioDB_schema.sql (sin
          // relación con esto) — se pisa explícitamente con la columna real estadoConsulta.
          estado: norm.estadoConsulta,
          ...evaluaciones
        });
      } else {
        const idx = localConsultations.findIndex(c => c.id === id && c.idCompania === session.idCompania);
        if (idx === -1) return res.status(404).json({ error: "Consulta no encontrada." });
        localConsultations[idx] = { ...localConsultations[idx], estado };
        res.json(localConsultations[idx]);
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Soft-delete: nunca se borra la fila (conserva el historial clínico) — solo se marca
  // activo = 0 y GET /api/consultations deja de listarla.
  app.delete("/api/consultations/:id", requireAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const idCompania = sessionOf(req).idCompania;
      if (dbConnected && pool) {
        const [result] = await pool.query(
          "UPDATE consultas SET activo = 0 WHERE id_consulta = ? AND idCompania = ?",
          [id, idCompania]
        );
        if ((result as any).affectedRows === 0) {
          return res.status(404).json({ error: "Consulta no encontrada." });
        }
        res.json({ success: true });
      } else {
        const idx = localConsultations.findIndex(c => c.id === id && c.idCompania === idCompania);
        if (idx === -1) return res.status(404).json({ error: "Consulta no encontrada." });
        localConsultations[idx] = { ...localConsultations[idx], activo: false };
        res.json({ success: true });
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // 5. Citas (Appointments)
  app.get("/api/citas", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      if (dbConnected && pool) {
        const [rows] = await pool.query("SELECT * FROM citas WHERE idCompania = ?", [session.idCompania]);
        res.json((rows as any[]).map(row => citaParaApi(normalizeRow(row, 'id'))));
      } else {
        res.json(localCitas.filter(c => c.idCompania === session.idCompania).map(citaParaApi));
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Alta y edición de citas desde la agenda. Es un manejador con nombre porque las rutas de reprogramación de la
  // clínica (POST /api/citas/:id/reprogramar) lo reutilizan con el mismo conjunto de validaciones de agenda.
  const guardarCitaClinica = async (req: express.Request, res: express.Response) => {
    try {
      // Solo la ruta de reprogramación (código del servidor, nunca el cuerpo de la petición) fija la cita de origen.
      const reprogramacion: { idCitaOrigen: number } | undefined = res.locals.reprogramacionClinica;
      const ct = req.body ?? {};
      const idCompania: number = sessionOf(req).idCompania;
      ct.idCompania = idCompania;
      const idCitaBody = ct.id ? parseInt(ct.id) : null;
      const idPaciente = parseInt(ct.idPaciente);
      const idProf = parseInt(ct.idUsuarioNutricionista);
      const duracion = parseInt(ct.duracionMinutos);
      const idServicio = ct.idServicio ? parseInt(ct.idServicio) : null;
      const estado = ct.estadoCita;
      const tipoVisita = ct.tipoVisita === "DOMICILIO" ? "DOMICILIO" : "CONSULTORIO";

      if (!ESTADOS_CITA.includes(estado)) return res.status(400).json({ error: "Estado de cita inválido." });
      if (!esFechaHoraValida(ct.fechaHora)) return res.status(400).json({ error: "Fecha y hora de la cita inválidas." });
      if (!idPaciente || !idProf) return res.status(400).json({ error: "Falta el paciente o el profesional de la cita." });
      if (!(duracion > 0)) return res.status(400).json({ error: "La duración de la cita no es válida." });
      if (ct.idServicio && !idServicio) return res.status(400).json({ error: "Servicio inválido." });
      const idConsultaCita: number | null = ct.idConsulta ? parseInt(ct.idConsulta) : null;
      if (ct.idConsulta && !idConsultaCita) return res.status(400).json({ error: "Consulta inválida." });
      const profesionalCita = await fetchUserById(idProf);
      if (profesionalCita?.rol === "Contador") return res.status(400).json({ error: "El usuario seleccionado no puede atender citas." });
      const fecha: string = ct.fechaHora.slice(0, 10);

      // Reglas de agenda (transición de estado, fecha pasada, solape con otras citas del profesional).
      const validarAgendaCita = (existing: any, citasDelDia: any[], bloqueosDelProfesional: CalendarBlock[], facturada: boolean) => {
        const errTransicion = validarTransicionEstado(existing ? existing.estadoCita : null, estado, { facturada });
        if (errTransicion) throw new CitaError(400, errTransicion);
        if (!esEstadoActivo(estado)) return; // registrar/editar en el pasado es válido si ya está cerrada/cancelada
        const pasoAActivo = !existing || !esEstadoActivo(existing.estadoCita);
        const fechaCambio = !existing || String(existing.fechaHora).slice(0, 16) !== ct.fechaHora;
        if ((pasoAActivo || fechaCambio) && fechaHoraEsPasada(ct.fechaHora)) {
          throw new CitaError(400, "No se puede programar ni confirmar una cita en una fecha y hora pasada.");
        }
        const cambioSlot = pasoAActivo || fechaCambio
          || Number(existing.idUsuarioNutricionista) !== idProf
          || Number(existing.duracionMinutos) !== duracion;
        if (cambioSlot && haySolapeConCitas({
          candidatoInicioMin: minutosDesdeMedianoche(ct.fechaHora.slice(11)),
          duracionMin: duracion,
          fecha,
          citasDelDia,
          excluirId: existing ? existing.id : null
        })) {
          throw new CitaError(409, "Este profesional ya tiene otra cita en ese horario. Elija otra fecha u hora.");
        }
        // Un bloqueo de agenda solo impide agendar o mover la cita; cambiar únicamente el estado no se valida.
        if (cambioSlot && haySolapeConBloqueos({
          candidatoInicioMin: minutosDesdeMedianoche(ct.fechaHora.slice(11)),
          duracionMin: duracion,
          fecha,
          bloqueos: bloqueosDelProfesional
        })) {
          throw new CitaError(409, "Ese horario está bloqueado en la agenda del profesional. Elija otra fecha u hora.");
        }
      };

      const db = dbConnected && pool ? pool : null;

      // Fase 1 (sin bloqueo): pertenencia a la empresa de la sesión y cita actual.
      let profesional: any;
      let pacienteOk = false;
      let consultaOk = true;
      let servicioOk = true;
      let servicioModalidad: unknown;
      let servicioEspecialidad: string | null = null;
      let existingPre: any;
      const citaConEspecialidad = await columnaExiste("citas", "especialidad");
      if (db) {
        const [uRows] = await db.query("SELECT * FROM usuarios WHERE id_usuario = ? AND idCompania = ?", [idProf, idCompania]);
        profesional = (uRows as any[]).map(r => normalizeRow(r, "id_usuario"))[0];
        const [pRows] = await db.query("SELECT id_paciente FROM pacientes WHERE id_paciente = ? AND idCompania = ?", [idPaciente, idCompania]);
        pacienteOk = (pRows as any[]).length > 0;
        if (idConsultaCita) {
          const [cOkRows] = await db.query("SELECT id_consulta FROM consultas WHERE id_consulta = ? AND idCompania = ?", [idConsultaCita, idCompania]);
          consultaOk = (cOkRows as any[]).length > 0;
        }
        if (idServicio) {
          const servicioConEspecialidad = await columnaExiste("servicios", "especialidad");
          const [sRows] = await db.query(`SELECT id_servicio, modalidad${servicioConEspecialidad ? ", especialidad" : ""} FROM servicios WHERE id_servicio = ? AND idCompania = ?`, [idServicio, idCompania]);
          servicioOk = (sRows as any[]).length > 0;
          servicioModalidad = (sRows as any[])[0]?.modalidad;
          servicioEspecialidad = normalizarEspecialidad((sRows as any[])[0]?.especialidad);
        }
        if (idCitaBody) {
          const [eRows] = await db.query("SELECT * FROM citas WHERE id = ? AND idCompania = ?", [idCitaBody, idCompania]);
          existingPre = (eRows as any[])[0];
        }
      } else {
        profesional = localUsers.find(u => u.id === idProf && u.idCompania === idCompania);
        pacienteOk = localPatients.some(p => p.id === idPaciente && p.idCompania === idCompania);
        if (idConsultaCita) consultaOk = localConsultations.some(c => c.id === idConsultaCita && c.idCompania === idCompania);
        if (idServicio) {
          const servicioLocal = localServicios.find(s => s.id === idServicio && s.idCompania === idCompania);
          servicioOk = !!servicioLocal;
          servicioModalidad = servicioLocal?.modalidad;
          servicioEspecialidad = normalizarEspecialidad(servicioLocal?.especialidad);
        }
        if (idCitaBody) existingPre = localCitas.find(c => c.id === idCitaBody && c.idCompania === idCompania);
      }
      if (!profesional) return res.status(400).json({ error: "El profesional no pertenece a esta empresa." });
      if (!pacienteOk) return res.status(400).json({ error: "El paciente no pertenece a esta empresa." });
      if (!consultaOk) return res.status(400).json({ error: "La consulta no pertenece a esta empresa." });
      if (!servicioOk) return res.status(400).json({ error: "El servicio no pertenece a esta empresa." });
      if (idServicio && !servicioCompatible(servicioModalidad, tipoVisita)) {
        return res.status(400).json({ error: "El servicio seleccionado no se ofrece en esta modalidad de visita." });
      }

      // Autogestión / historial: los campos que administra el servidor nunca se toman del cuerpo. Toda cancelación
      // lleva motivo (se exige solo si la migración de autogestión está aplicada, para no romper la agenda sin ella).
      const motivoEntrada = ct.motivoCancelacion;
      for (const campo of ["tokenGestionHash", "reprogramaciones", "idCitaOrigen", "idCitaDerivada", "canceladaPor", "canceladaEn", "motivoCancelacion", "idTarjetaFidelidadCanje"]) delete ct[campo];
      const autogestion = await autogestionLista();
      let motivoCancelacion: string | null = null;
      if (autogestion && estado === "CANCELADA" && existingPre?.estadoCita !== "CANCELADA") {
        const validacionMotivo = validarMotivoCancelacion(motivoEntrada);
        if ("error" in validacionMotivo) return res.status(400).json({ error: validacionMotivo.error });
        motivoCancelacion = validacionMotivo.motivo;
      }

      // Especialidad de la cita (clínicas con varias). Solo se valida si la cita es nueva o cambian
      // profesional, servicio o especialidad, para no bloquear la edición de citas anteriores.
      // undefined = conservar la guardada.
      const listaEspecialidades = (await fetchCompanyById(idCompania))?.especialidades ?? [];
      let especialidadCita: string | null | undefined;
      if (!hayVariasEspecialidades(listaEspecialidades)) {
        especialidadCita = null;
      } else {
        const elegidaBody = ct.especialidad !== undefined ? ct.especialidad : existingPre?.especialidad;
        const cambiaEspecialidad = !existingPre
          || Number(existingPre.idUsuarioNutricionista) !== idProf
          || Number(existingPre.idServicio ?? 0) !== (idServicio ?? 0)
          || (ct.especialidad !== undefined && normalizarEspecialidad(ct.especialidad) !== normalizarEspecialidad(existingPre.especialidad));
        if (cambiaEspecialidad) {
          const validacionEsp = validarEspecialidadCita({
            lista: listaEspecialidades,
            elegida: elegidaBody,
            especialidadProfesional: profesional.especialidad,
            especialidadServicio: servicioEspecialidad
          });
          if ("error" in validacionEsp) return res.status(400).json({ error: validacionEsp.error });
          especialidadCita = validacionEsp.especialidad;
        }
      }
      ct.especialidad = especialidadCita !== undefined ? especialidadCita : normalizarEspecialidad(existingPre?.especialidad);

      // Datos de la visita a domicilio. Los detalles adicionales se exigen en alta, al pasar de
      // consultorio a domicilio o al cambiar el punto de referencia (no al editar solo el estado de
      // una cita antigua). Para consultorio se limpian todos los datos de domicilio.
      const esDomicilio = tipoVisita === "DOMICILIO";
      const COORD_EPS = 1e-6; // las columnas son DECIMAL(10,7)
      const antesDomicilio = !!existingPre && existingPre.tipoVisita === "DOMICILIO";
      const cambioTipoVisita = !!existingPre && !antesDomicilio && esDomicilio;
      // Para citas antiguas puede faltar dirección o coordenadas, por eso las coordenadas son anulables.
      let datosDomicilio: { direccionDomicilio: string | null; pacienteLat: number | null; pacienteLng: number | null; domicilioDetalles: string | null } | null = null;
      let cambioCoordenadas = false;
      if (esDomicilio) {
        const textoONull = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
        const numeroONull = (v: unknown): number | null => {
          if (v === null || v === undefined || v === "") return null;
          const n = Number(v);
          return Number.isFinite(n) ? n : null;
        };
        const mismaCoordenada = (a: number | null, b: number | null) =>
          a === null || b === null ? a === b : Math.abs(a - b) <= COORD_EPS;
        // Cita que ya era a domicilio y cuya ubicación no cambia (incluido el caso de ambas vacías):
        // si lo guardado estaba incompleto, se conserva tal cual para no bloquear el cambio de estado.
        let conservarGuardados = false;
        if (existingPre && antesDomicilio) {
          const guardadaDireccion = textoONull(existingPre.direccionDomicilio);
          const guardadaLat = numeroONull(existingPre.pacienteLat);
          const guardadaLng = numeroONull(existingPre.pacienteLng);
          const sinCambios = textoONull(ct.direccionDomicilio) === guardadaDireccion
            && mismaCoordenada(numeroONull(ct.pacienteLat), guardadaLat)
            && mismaCoordenada(numeroONull(ct.pacienteLng), guardadaLng);
          const guardadoIncompleto = !guardadaDireccion || guardadaLat === null || guardadaLng === null;
          if (sinCambios && guardadoIncompleto) {
            conservarGuardados = true;
            datosDomicilio = {
              direccionDomicilio: guardadaDireccion,
              pacienteLat: guardadaLat,
              pacienteLng: guardadaLng,
              domicilioDetalles: textoONull(existingPre.domicilioDetalles),
            };
          }
        }
        if (!conservarGuardados) {
          const previa = validarDatosDomicilio(ct, { exigirDetalles: false });
          if ("error" in previa) return res.status(400).json({ error: previa.error });
          cambioCoordenadas = !existingPre || !antesDomicilio
            || existingPre.pacienteLat == null || existingPre.pacienteLng == null
            || Math.abs(Number(existingPre.pacienteLat) - previa.datos.pacienteLat) > COORD_EPS
            || Math.abs(Number(existingPre.pacienteLng) - previa.datos.pacienteLng) > COORD_EPS;
          const exigirDetalles = !existingPre || cambioTipoVisita || cambioCoordenadas;
          const validacion = validarDatosDomicilio(ct, { exigirDetalles });
          if ("error" in validacion) return res.status(400).json({ error: validacion.error });
          datosDomicilio = validacion.datos;
        }
      }

      // Caso legal opcional: si el cliente no lo envía al editar, se conserva el de la cita.
      const idCaso: number | null = ct.idCaso === undefined
        ? (existingPre?.idCaso ?? null)
        : (ct.idCaso === null || ct.idCaso === "" ? null : parseInt(ct.idCaso));
      // Un caso cerrado solo se rechaza al asignarlo o cambiarlo: editar una cita que ya lo tenía sigue funcionando.
      const casoCambia = idCaso !== null && Number(existingPre?.idCaso ?? 0) !== idCaso;
      const errorCaso = await errorCasoDeCliente(idCaso, idCompania, idPaciente, casoCambia ? "El caso está cerrado; reábralo para agendar en él." : undefined);
      if (errorCaso) return res.status(errorCaso.status).json({ error: errorCaso.error });
      ct.idCaso = idCaso;

      // Reagendar una cita a domicilio: recalcular el traslado (misma lógica que la ruta pública).
      // Si no se puede calcular se conserva el valor anterior. Excederlo se permite (personal
      // interno) pero se devuelve una advertencia.
      // Nunca se confía en el tiempo de traslado enviado por el cliente: se recalcula o se conserva el guardado.
      const advertencias: string[] = [];
      const reagendada = !!existingPre && (String(existingPre.fechaHora).slice(0, 16) !== ct.fechaHora || Number(existingPre.idUsuarioNutricionista) !== idProf);
      const tiempoAnterior: number | null = existingPre?.tiempoTrasladoMinutos != null ? Number(existingPre.tiempoTrasladoMinutos) : null;
      let tiempoTraslado: number | null = null;
      if (esDomicilio) {
        const ubicacionCambio = !existingPre || cambioTipoVisita || cambioCoordenadas;
        const sinCoordenadas = datosDomicilio?.pacienteLat == null || datosDomicilio?.pacienteLng == null;
        const recalcular = !sinCoordenadas && esEstadoActivo(estado) && (!existingPre || reagendada || cambioCoordenadas || cambioTipoVisita);
        if (!recalcular) {
          tiempoTraslado = ubicacionCambio ? null : tiempoAnterior;
        } else {
          const origen = await origenTrasladoCita({ profesional, idProfesional: idProf, fechaHora: ct.fechaHora, excluirIdCita: existingPre?.id ?? null });
          if (!origen) {
            advertencias.push("El profesional no tiene configurada su ubicación base (Mi perfil); no se calculó el tiempo de traslado.");
          } else {
            try {
              tiempoTraslado = await calcularTiempoTrasladoMinutos({
                ...origen, destinoLat: datosDomicilio!.pacienteLat as number, destinoLng: datosDomicilio!.pacienteLng as number
              });
              const maxTraslado = profesional.maxTiempoTrasladoMinutos != null ? Number(profesional.maxTiempoTrasladoMinutos) : null;
              if (maxTraslado != null && tiempoTraslado > maxTraslado) {
                advertencias.push(`El tiempo de traslado estimado (${tiempoTraslado} min) supera el máximo que este profesional acepta (${maxTraslado} min).`);
              }
            } catch (err: any) {
              // TrasladoNoCalculableError, TrasladoServicioNoDisponibleError o falla de red: no bloquea.
              console.warn("No se pudo calcular el traslado de la cita:", err?.message || err);
              tiempoTraslado = ubicacionCambio ? null : tiempoAnterior;
              advertencias.push("No se pudo calcular el tiempo de traslado con Google; la cita se guardó sin ese dato.");
            }
          }
        }
      }
      const advertencia: string | undefined = advertencias.length > 0 ? advertencias.join(" ") : undefined;

      ct.tipoVisita = tipoVisita;
      ct.direccionDomicilio = datosDomicilio?.direccionDomicilio ?? null;
      ct.pacienteLat = datosDomicilio?.pacienteLat ?? null;
      ct.pacienteLng = datosDomicilio?.pacienteLng ?? null;
      ct.domicilioDetalles = datosDomicilio?.domicilioDetalles ?? null;
      ct.tiempoTrasladoMinutos = tiempoTraslado;

      const valores = [
        idCompania, idPaciente, idProf, idConsultaCita, idServicio, ct.fechaHora, duracion, estado, ct.notas || "",
        tipoVisita, ct.direccionDomicilio, ct.pacienteLat, ct.pacienteLng, ct.tiempoTrasladoMinutos,
        idCaso, ct.domicilioDetalles
      ];

      if (db) {
        // Fase 2: transacción con lock sobre el profesional (siempre existe; ver POST /api/public/citas)
        // para que dos solicitudes simultáneas no agenden doble.
        const connection = await db.getConnection();
        try {
          await connection.beginTransaction();
          await connection.query("SELECT id_usuario FROM usuarios WHERE id_usuario = ? FOR UPDATE", [idProf]);

          let existing: any;
          if (idCitaBody) {
            const [eRows] = await connection.query("SELECT * FROM citas WHERE id = ? AND idCompania = ?", [idCitaBody, idCompania]);
            existing = (eRows as any[])[0];
          }
          const [cRows] = await connection.query("SELECT * FROM citas WHERE idUsuarioNutricionista = ? AND fechaHora LIKE ? AND estadoCita <> 'CANCELADA'", [idProf, `${fecha}%`]);
          let facturada = false;
          if (existing && existing.estadoCita === "COMPLETADA" && estado === "CANCELADA") {
            const [fRows] = await connection.query("SELECT id_factura FROM facturas WHERE idCita = ? AND idCompania = ? AND estado IN ('ACEPTADA', 'ENVIADA') LIMIT 1", [existing.id, idCompania]);
            facturada = (fRows as any[]).length > 0;
          }
          const [bRows] = await connection.query("SELECT * FROM calendar_blocks WHERE idUsuarioNutricionista = ? AND idCompania = ?", [idProf, idCompania]);
          validarAgendaCita(existing, cRows as any[], bRows as CalendarBlock[], facturada);
          // Cita nueva que reprograma una cancelada / no asistida: la original sigue siendo reprogramable y aún no
          // originó otra (con la fila original bloqueada, dos solicitudes simultáneas no crean dos citas).
          if (reprogramacion) await verificarCitaOrigenReprogramable(connection, reprogramacion.idCitaOrigen, idCompania);

          // confirmacionEnviadaEn / recordatorioEnviadoEn / cancelacionEnviadaEn son columnas sin uso:
          // ya no se tocan (quedan como estén en la base).
          if (existing) {
            // Fidelidad: cancelar o marcar "no asistió" una sesión gratis deshace el canje (la tarjeta vuelve a quedar
            // disponible). Va ANTES de modificar la cita para respetar el orden de bloqueo paciente -> cita -> tarjetas.
            if (existing.idTarjetaFidelidadCanje != null && (estado === "CANCELADA" || estado === "NO_ASISTIO") && existing.estadoCita !== estado) {
              await fijarUsuarioAuditoria(connection, await nombreUsuarioSesion(sessionOf(req)));
              await revertirCanjePorCita(connection, {
                idCompania, idCita: existing.id, idUsuario: sessionOf(req).userId,
                motivo: estado === "CANCELADA" ? "Cita cancelada." : "Cita marcada como no asistió."
              });
              existing.idTarjetaFidelidadCanje = null;
            }
            await connection.query(
              `UPDATE citas SET idCompania = ?, idPaciente = ?, idUsuarioNutricionista = ?, idConsulta = ?, idServicio = ?, fechaHora = ?, duracionMinutos = ?, estadoCita = ?, notas = ?, tipoVisita = ?, direccionDomicilio = ?, pacienteLat = ?, pacienteLng = ?, tiempoTrasladoMinutos = ?, idCaso = ?, domicilioDetalles = ?${citaConEspecialidad && especialidadCita !== undefined ? ", especialidad = ?" : ""} WHERE id = ?`,
              [...valores, ...(citaConEspecialidad && especialidadCita !== undefined ? [especialidadCita] : []), existing.id]
            );
            ct.id = existing.id;
            ct.origen = existing.origen ?? "PERSONAL";
            if (existing.idTarjetaFidelidadCanje !== undefined) ct.idTarjetaFidelidadCanje = existing.idTarjetaFidelidadCanje;
          } else {
            const [result] = await connection.query(
              `INSERT INTO citas (idCompania, idPaciente, idUsuarioNutricionista, idConsulta, idServicio, fechaHora, duracionMinutos, estadoCita, notas, tipoVisita, direccionDomicilio, pacienteLat, pacienteLng, tiempoTrasladoMinutos, idCaso, domicilioDetalles${citaConEspecialidad ? ", especialidad" : ""}, origen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?${citaConEspecialidad ? ", ?" : ""}, 'PERSONAL')`,
              [...valores, ...(citaConEspecialidad ? [especialidadCita ?? null] : [])]
            );
            ct.id = (result as any).insertId;
            ct.origen = "PERSONAL";
          }
          Object.assign(ct, await registrarCambioCita({
            conn: connection, idCompania, idCita: ct.id,
            anterior: existing ? { estadoCita: existing.estadoCita, fechaHora: String(existing.fechaHora), idUsuarioNutricionista: Number(existing.idUsuarioNutricionista) } : null,
            nuevo: { estadoCita: estado, fechaHora: ct.fechaHora, idUsuarioNutricionista: idProf },
            origen: "CLINICA", idUsuarioActor: sessionOf(req).userId,
            idCitaOrigen: reprogramacion?.idCitaOrigen ?? null, motivoCancelacion
          }));
          await connection.commit();
        } catch (err) {
          try { await connection.rollback(); } catch { /* conexión ya caída */ }
          throw err;
        } finally {
          connection.release();
        }
      } else {
        const existing = idCitaBody ? localCitas.find(c => c.id === idCitaBody && c.idCompania === idCompania) : undefined;
        const citasDelDia = localCitas.filter(c => c.idUsuarioNutricionista === idProf && c.fechaHora.startsWith(fecha) && c.estadoCita !== "CANCELADA");
        const facturada = !!existing && existing.estadoCita === "COMPLETADA" && estado === "CANCELADA"
          && localFacturas.some(f => f.idCita === existing.id && f.idCompania === idCompania && (f.estado === "ACEPTADA" || f.estado === "ENVIADA"));
        const bloqueosLocales = localCalendarBlocks.filter(b => b.idUsuarioNutricionista === idProf && b.idCompania === idCompania);
        validarAgendaCita(existing, citasDelDia, bloqueosLocales, facturada);
        if (reprogramacion) await verificarCitaOrigenReprogramable(null, reprogramacion.idCitaOrigen, idCompania);
        if (existing) {
          ct.id = existing.id;
          ct.origen = (existing as any).origen ?? "PERSONAL";
          // Se conservan los campos que administra el servidor (token, reprogramaciones, cancelación...).
          localCitas = localCitas.map(item => item.id === existing.id ? { ...existing, ...ct } : item);
        } else {
          ct.id = Math.max(0, ...localCitas.map(item => item.id)) + 1;
          ct.origen = "PERSONAL";
          localCitas.push({ ...ct });
        }
        Object.assign(ct, await registrarCambioCita({
          conn: null, idCompania, idCita: ct.id,
          anterior: existing ? { estadoCita: existing.estadoCita, fechaHora: String(existing.fechaHora), idUsuarioNutricionista: Number(existing.idUsuarioNutricionista) } : null,
          nuevo: { estadoCita: estado, fechaHora: ct.fechaHora, idUsuarioNutricionista: idProf },
          origen: "CLINICA", idUsuarioActor: sessionOf(req).userId,
          idCitaOrigen: reprogramacion?.idCitaOrigen ?? null, motivoCancelacion
        }));
      }
      res.json(advertencia ? { ...ct, advertencia } : ct);
    } catch (err: any) {
      if (err instanceof CitaError) return res.status(err.status).json({ error: mensajeErrorPublico(err) });
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  };
  app.post("/api/citas", requireAuth, guardarCitaClinica);

  /** Cita de la empresa (nunca de otra), o undefined. */
  async function citaDeCompania(idCita: number, idCompania: number): Promise<any | undefined> {
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT * FROM citas WHERE id = ? AND idCompania = ?", [idCita, idCompania]);
      return (rows as any[]).map(row => normalizeRow(row, "id"))[0];
    }
    return localCitas.find(c => c.id === idCita && c.idCompania === idCompania);
  }

  // Cancelar una cita desde la clínica: motivo obligatorio, historial con el usuario que lo hizo. La cita nunca se
  // elimina. Con `notificar` se envía el aviso de cancelación al paciente (la agenda lo pide por su cuenta con
  // POST /api/notifications/send para registrar el envío en su pantalla, y entonces no lo manda aquí).
  app.post("/api/citas/:id/cancelar", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      const idCompania = session.idCompania;
      const idCita = parseInt(req.params.id);
      if (!idCita) return res.status(400).json({ error: "Cita inválida." });
      if (!(await autogestionLista())) return res.status(503).json({ error: MENSAJE_AUTOGESTION_NO_DISPONIBLE });
      const motivo = validarMotivoCancelacion(req.body?.motivo);
      if ("error" in motivo) return res.status(400).json({ error: motivo.error });
      const previa = await citaDeCompania(idCita, idCompania);
      if (!previa) return res.status(404).json({ error: "Cita no encontrada." });

      let actualizada: any;
      if (dbConnected && pool) {
        const connection = await pool.getConnection();
        try {
          await connection.beginTransaction();
          await connection.query("SELECT id_usuario FROM usuarios WHERE id_usuario = ? AND idCompania = ? FOR UPDATE", [previa.idUsuarioNutricionista, idCompania]);
          // Sesión gratis de fidelidad: el paciente se bloquea antes que la cita (orden paciente -> cita -> tarjetas).
          if (previa.idTarjetaFidelidadCanje != null) {
            await connection.query("SELECT id_paciente FROM pacientes WHERE id_paciente = ? AND idCompania = ? FOR UPDATE", [previa.idPaciente, idCompania]);
          }
          const [rows] = await connection.query("SELECT * FROM citas WHERE id = ? AND idCompania = ? FOR UPDATE", [idCita, idCompania]);
          const actual = (rows as any[])[0];
          if (!actual) throw new CitaError(404, "Cita no encontrada.");
          if (actual.estadoCita === "CANCELADA") throw new CitaError(409, "La cita ya está cancelada.");
          let facturada = false;
          if (actual.estadoCita === "COMPLETADA") {
            const [fRows] = await connection.query("SELECT id_factura FROM facturas WHERE idCita = ? AND idCompania = ? AND estado IN ('ACEPTADA', 'ENVIADA') LIMIT 1", [actual.id, idCompania]);
            facturada = (fRows as any[]).length > 0;
          }
          const errTransicion = validarTransicionEstado(actual.estadoCita, "CANCELADA", { facturada });
          if (errTransicion) throw new CitaError(400, errTransicion);
          // Fidelidad: cancelar una sesión gratis deshace el canje (la tarjeta vuelve a quedar disponible).
          if (actual.idTarjetaFidelidadCanje != null) {
            await fijarUsuarioAuditoria(connection, await nombreUsuarioSesion(session));
            await revertirCanjePorCita(connection, { idCompania, idCita: actual.id, idUsuario: session.userId, motivo: "Cita cancelada." });
          }
          await connection.query("UPDATE citas SET estadoCita = 'CANCELADA' WHERE id = ? AND idCompania = ?", [actual.id, idCompania]);
          const campos = await registrarCambioCita({
            conn: connection, idCompania, idCita: actual.id,
            anterior: { estadoCita: actual.estadoCita, fechaHora: String(actual.fechaHora), idUsuarioNutricionista: Number(actual.idUsuarioNutricionista) },
            nuevo: { estadoCita: "CANCELADA", fechaHora: String(actual.fechaHora), idUsuarioNutricionista: Number(actual.idUsuarioNutricionista) },
            origen: "CLINICA", idUsuarioActor: session.userId, motivoCancelacion: motivo.motivo
          });
          await connection.commit();
          actualizada = { ...normalizeRow(actual, "id"), estadoCita: "CANCELADA", idTarjetaFidelidadCanje: null, ...campos };
        } catch (err) {
          try { await connection.rollback(); } catch { /* conexión ya caída */ }
          throw err;
        } finally {
          connection.release();
        }
      } else {
        const actual: any = localCitas.find(c => c.id === idCita && c.idCompania === idCompania);
        if (!actual) return res.status(404).json({ error: "Cita no encontrada." });
        if (actual.estadoCita === "CANCELADA") return res.status(409).json({ error: "La cita ya está cancelada." });
        const facturada = actual.estadoCita === "COMPLETADA"
          && localFacturas.some(f => f.idCita === actual.id && f.idCompania === idCompania && (f.estado === "ACEPTADA" || f.estado === "ENVIADA"));
        const errTransicion = validarTransicionEstado(actual.estadoCita, "CANCELADA", { facturada });
        if (errTransicion) return res.status(400).json({ error: errTransicion });
        const anterior = { estadoCita: actual.estadoCita, fechaHora: String(actual.fechaHora), idUsuarioNutricionista: Number(actual.idUsuarioNutricionista) };
        actual.estadoCita = "CANCELADA";
        const campos = await registrarCambioCita({
          conn: null, idCompania, idCita: actual.id, anterior, nuevo: { ...anterior, estadoCita: "CANCELADA" },
          origen: "CLINICA", idUsuarioActor: session.userId, motivoCancelacion: motivo.motivo
        });
        actualizada = { ...actual, ...campos };
      }

      if (req.body?.notificar === true) {
        const company = await fetchCompanyById(idCompania);
        let paciente: Patient | undefined;
        let profesional: any;
        if (dbConnected && pool) {
          const [pRows] = await pool.query("SELECT * FROM pacientes WHERE id_paciente = ? AND idCompania = ?", [actualizada.idPaciente, idCompania]);
          paciente = (pRows as any[]).map(row => normalizeRow(row, "id_paciente"))[0];
          const [uRows] = await pool.query("SELECT * FROM usuarios WHERE id_usuario = ? AND idCompania = ?", [actualizada.idUsuarioNutricionista, idCompania]);
          profesional = (uRows as any[]).map(row => normalizeRow(row, "id_usuario"))[0];
        } else {
          paciente = localPatients.find(p => p.id === actualizada.idPaciente && p.idCompania === idCompania);
          profesional = localUsers.find(u => u.id === actualizada.idUsuarioNutricionista && u.idCompania === idCompania);
        }
        if (company && paciente) {
          await enviarCorreosCita({ company, paciente, profesional, cita: actualizada, tipoNotif: "CANCELACION", eventoProfesional: null });
        }
      }
      res.json(citaParaApi(actualizada));
    } catch (err: any) {
      if (err instanceof CitaError) return res.status(err.status).json({ error: mensajeErrorPublico(err) });
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Reprogramar una cita desde la clínica. Cita activa: se mueve la misma fila (fecha/hora y, si se indica,
  // profesional). Cita CANCELADA o NO_ASISTIO: la original no cambia y nace una cita nueva enlazada (idCitaOrigen),
  // una sola vez por cancelada. En ambos casos se aplican exactamente las validaciones de POST /api/citas (se
  // reutiliza ese manejador: solape, bloqueos, fecha pasada, especialidad, traslado, transacción con lock).
  app.post("/api/citas/:id/reprogramar", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      const idCita = parseInt(req.params.id);
      if (!idCita) return res.status(400).json({ error: "Cita inválida." });
      const fechaHora: unknown = req.body?.fechaHora;
      if (!esFechaHoraValida(fechaHora)) return res.status(400).json({ error: "Fecha y hora de la cita inválidas." });
      const idProfesional = parseInt(req.body?.idUsuarioNutricionista);
      if (!idProfesional) return res.status(400).json({ error: "Elija el profesional que atenderá la cita." });
      const existente = await citaDeCompania(idCita, idCompania);
      if (!existente) return res.status(404).json({ error: "Cita no encontrada." });

      const base = citaParaApi(existente) as Record<string, any>;
      if (esEstadoActivo(existente.estadoCita)) {
        req.body = { ...base, fechaHora, idUsuarioNutricionista: idProfesional };
      } else if (existente.estadoCita === "CANCELADA" || existente.estadoCita === "NO_ASISTIO") {
        if (!(await autogestionLista())) return res.status(503).json({ error: MENSAJE_AUTOGESTION_NO_DISPONIBLE });
        const company = await fetchCompanyById(idCompania);
        // La cita nueva no hereda lo propio de la original: id, consulta, cancelación ni contador. Su estado inicial
        // sigue la misma regla de la clínica que usa la reserva en línea.
        const { id: _id, idConsulta: _idConsulta, motivoCancelacion: _m, canceladaPor: _p, canceladaEn: _e, reprogramaciones: _r, idCitaOrigen: _o, ...heredado } = base;
        req.body = {
          ...heredado,
          id: 0,
          idConsulta: null,
          estadoCita: company?.requiereConfirmacionCitas ? "PROGRAMADA" : "CONFIRMADA",
          fechaHora,
          idUsuarioNutricionista: idProfesional,
          tiempoTrasladoMinutos: null
        };
        res.locals.reprogramacionClinica = { idCitaOrigen: existente.id };
      } else {
        return res.status(409).json({ error: "Solo se pueden reprogramar citas activas, canceladas o marcadas como no asistió." });
      }
      return guardarCitaClinica(req, res);
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Historial de cambios de una cita, con la cita de la que nació (si se reprogramó una cancelada) y la que originó.
  app.get("/api/citas/:id/historial", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      const idCita = parseInt(req.params.id);
      if (!idCita) return res.status(400).json({ error: "Cita inválida." });
      const cita = await citaDeCompania(idCita, idCompania);
      if (!cita) return res.status(404).json({ error: "Cita no encontrada." });
      // Sin la migración de autogestión no hay historial ni citas enlazadas.
      if (!(await autogestionLista())) return res.json({ historial: [], citaOrigen: null, citaDerivada: null });
      const resumen = (c: any) => c ? { id: c.id, fechaHora: String(c.fechaHora).slice(0, 16), estadoCita: c.estadoCita, idUsuarioNutricionista: c.idUsuarioNutricionista } : null;
      const origen = cita.idCitaOrigen ? await citaDeCompania(Number(cita.idCitaOrigen), idCompania) : undefined;
      const derivada = await citaDerivadaDe(cita.id, idCompania);
      res.json({ historial: await leerHistorialCita(cita.id, idCompania), citaOrigen: resumen(origen), citaDerivada: resumen(derivada) });
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Las citas nunca se eliminan (ver POST /api/citas) — solo cambian de
  // estadoCita a CANCELADA, para conservar el historial. Por eso no existe
  // un DELETE /api/citas/:id.

  // 9. Calendar Blocks (specialist agenda blocking)
  app.get("/api/calendar-blocks", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      if (dbConnected && pool) {
        const [rows] = await pool.query("SELECT * FROM calendar_blocks WHERE idCompania = ?", [session.idCompania]);
        res.json(rows);
      } else {
        res.json(localCalendarBlocks.filter(b => b.idCompania === session.idCompania));
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/calendar-blocks", requireAuth, async (req, res) => {
    try {
      const b = req.body ?? {};
      b.idCompania = sessionOf(req).idCompania;
      // id 0 o ausente = bloqueo nuevo (el id lo asigna el servidor); un id > 0 debe ser de esta empresa.
      const idBloque = Number(b.id) || 0;
      // El profesional del bloqueo debe pertenecer a la empresa de la sesión.
      const idProfBloque = parseInt(b.idUsuarioNutricionista);
      if (!idProfBloque) return res.status(400).json({ error: "Falta el profesional del bloqueo." });
      b.idUsuarioNutricionista = idProfBloque;
      const ERROR_PROFESIONAL_AJENO = "El profesional no pertenece a esta empresa.";
      if (dbConnected && pool) {
        // Transacción con el mismo lock que usan las citas (fila del profesional en `usuarios`; ver
        // POST /api/citas): una reserva concurrente no puede insertarse mientras se crea o mueve un bloqueo.
        const connection = await pool.getConnection();
        try {
          await connection.beginTransaction();
          const [profRows] = await connection.query("SELECT id_usuario FROM usuarios WHERE id_usuario = ? AND idCompania = ? FOR UPDATE", [idProfBloque, b.idCompania]);
          if ((profRows as any[]).length === 0) {
            await connection.rollback();
            return res.status(400).json({ error: ERROR_PROFESIONAL_AJENO });
          }
          if (idBloque > 0) {
            // Scoped by idCompania too — see comment on the equivalent usuarios check above.
            const [exists] = await connection.query("SELECT id FROM calendar_blocks WHERE id = ? AND idCompania = ? FOR UPDATE", [idBloque, b.idCompania]);
            if ((exists as any).length === 0) {
              await connection.rollback();
              return res.status(404).json({ error: "Bloqueo no encontrado." });
            }
            await connection.query(
              "UPDATE calendar_blocks SET idCompania = ?, idUsuarioNutricionista = ?, fechaInicio = ?, fechaFin = ?, horaInicio = ?, horaFin = ?, motivo = ? WHERE id = ? AND idCompania = ?",
              [b.idCompania, idProfBloque, b.fechaInicio, b.fechaFin, b.horaInicio || null, b.horaFin || null, b.motivo || '', idBloque, b.idCompania]
            );
            await connection.commit();
            return res.json(b);
          }
          const [result] = await connection.query(
            "INSERT INTO calendar_blocks (idCompania, idUsuarioNutricionista, fechaInicio, fechaFin, horaInicio, horaFin, motivo) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [b.idCompania, idProfBloque, b.fechaInicio, b.fechaFin, b.horaInicio || null, b.horaFin || null, b.motivo || '']
          );
          await connection.commit();
          b.id = (result as any).insertId;
          res.json(b);
        } catch (err) {
          try { await connection.rollback(); } catch { /* conexión ya caída */ }
          throw err;
        } finally {
          connection.release();
        }
      } else {
        if (!localUsers.some(u => u.id === idProfBloque && u.idCompania === b.idCompania)) return res.status(400).json({ error: ERROR_PROFESIONAL_AJENO });
        if (idBloque > 0) {
          if (!localCalendarBlocks.some(item => item.id === idBloque && item.idCompania === b.idCompania)) return res.status(404).json({ error: "Bloqueo no encontrado." });
          b.id = idBloque;
          localCalendarBlocks = localCalendarBlocks.map(item => item.id === idBloque ? b : item);
        } else {
          b.id = Math.max(0, ...localCalendarBlocks.map(item => item.id)) + 1;
          localCalendarBlocks.push(b);
        }
        res.json(b);
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.delete("/api/calendar-blocks/:id", requireAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const idCompania = sessionOf(req).idCompania;
      if (dbConnected && pool) {
        await pool.query("DELETE FROM calendar_blocks WHERE id = ? AND idCompania = ?", [id, idCompania]);
        res.json({ success: true });
      } else {
        localCalendarBlocks = localCalendarBlocks.filter(item => !(item.id === id && item.idCompania === idCompania));
        res.json({ success: true });
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.get("/api/porcentajes-dieta", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      if (dbConnected && pool) {
        const [rows] = await pool.query("SELECT * FROM compania_porcentajes_dieta WHERE idCompania = ?", [session.idCompania]);
        res.json(rows);
      } else {
        res.json(localPorcentajesDieta.filter(p => p.idCompania === session.idCompania));
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/porcentajes-dieta", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      if (session.rol !== "Administrador" && !isSaasAdmin(session)) {
        return res.status(403).json({ error: "Solo un Administrador puede modificar los porcentajes de la empresa." });
      }
      const p = req.body;
      p.idCompania = session.idCompania;
      const porcentajeNum = parseFloat(p.porcentaje);
      if (!Number.isFinite(porcentajeNum) || porcentajeNum < 0 || porcentajeNum > 100) {
        return res.status(400).json({ error: "porcentaje debe ser un número entre 0 y 100" });
      }
      p.porcentaje = porcentajeNum;
      if (dbConnected && pool) {
        if (p.id) {
          const [exists] = await pool.query("SELECT id FROM compania_porcentajes_dieta WHERE id = ? AND idCompania = ?", [p.id, parseInt(p.idCompania)]);
          if ((exists as any).length > 0) {
            await pool.query(
              "UPDATE compania_porcentajes_dieta SET idCompania = ?, porcentaje = ? WHERE id = ?",
              [parseInt(p.idCompania), p.porcentaje, p.id]
            );
            return res.json(p);
          }
        }
        const [result] = await pool.query(
          "INSERT INTO compania_porcentajes_dieta (idCompania, porcentaje) VALUES (?, ?)",
          [parseInt(p.idCompania), p.porcentaje]
        );
        p.id = (result as any).insertId;
        res.json(p);
      } else {
        if (p.id) {
          localPorcentajesDieta = localPorcentajesDieta.map(item => item.id === p.id ? p : item);
        } else {
          p.id = Math.max(0, ...localPorcentajesDieta.map(item => item.id)) + 1;
          localPorcentajesDieta.push(p);
        }
        res.json(p);
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.delete("/api/porcentajes-dieta/:id", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      if (session.rol !== "Administrador" && !isSaasAdmin(session)) {
        return res.status(403).json({ error: "Solo un Administrador puede modificar los porcentajes de la empresa." });
      }
      const id = parseInt(req.params.id);
      const idCompania = session.idCompania;
      if (dbConnected && pool) {
        await pool.query("DELETE FROM compania_porcentajes_dieta WHERE id = ? AND idCompania = ?", [id, idCompania]);
        res.json({ success: true });
      } else {
        localPorcentajesDieta = localPorcentajesDieta.filter(item => !(item.id === id && item.idCompania === idCompania));
        res.json({ success: true });
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // --- Perfil Legal: casos y documentos (spec 2026-10-19-perfil-legal-casos-documentos) ---
  // El cliente es una fila de `pacientes`; de cada documento solo se guarda dónde está físicamente.

  const formatearActuacion = (a: any): ActuacionCaso => ({
    id: a.id, idCaso: a.idCaso, tipo: a.tipo, fecha: a.fecha, hora: a.hora || null,
    descripcion: a.descripcion || '', cumplida: !!Number(a.cumplida), creadoEn: a.creadoEn
  });

  const formatearCaso = (row: any, documentos: DocumentoCaso[], actuaciones: ActuacionCaso[], comprobantes: ComprobanteCaso[], cuentas: CuentaCobrarCaso[], calculos: Map<string, { calculo: CalculoHonorarios; nombre: string }>, consultasPorFacturar: number): CasoLegal => {
    const honorarios = row.honorariosPactados == null ? null : Number(row.honorariosPactados);
    // Sin modalidad (casos anteriores) se comporta como monto pactado con IVA incluido, como siempre.
    const modalidad: string | null = row.modalidadHonorarios || null;
    const incluyeIva = row.honorariosIncluyenIva == null ? true : !!Number(row.honorariosIncluyenIva);
    const calculo: CalculoHonorarios = (modalidad && calculos.get(modalidad)?.calculo) || 'MONTO';
    return {
      ...row,
      recordatorioCadaDias: Number(row.recordatorioCadaDias) || 0,
      notas: row.notas || '',
      juzgado: row.juzgado || '',
      contraparte: row.contraparte || '',
      honorariosPactados: honorarios,
      modalidadHonorarios: modalidad,
      honorariosIncluyenIva: incluyeIva,
      documentos: documentos.filter(d => d.idCaso === row.id).map(d => ({ ...d, notas: d.notas || '' })),
      actuaciones: actuaciones.filter(a => a.idCaso === row.id).map(formatearActuacion)
        .sort((a, b) => (a.fecha === b.fecha ? (a.hora || '').localeCompare(b.hora || '') || a.id - b.id : a.fecha < b.fecha ? -1 : 1)),
      resumen: calcularResumenCaso(honorarios, comprobantes, cuentas, { modalidad, nombreModalidad: modalidad ? (calculos.get(modalidad)?.nombre ?? null) : null, calculo, incluyeIva, consultasPorFacturar })
    };
  };

  /** Cómo calcula cada modalidad de honorarios (código → calculo). Sin la tabla (migración sin aplicar) queda vacío: todo es monto. */
  async function calculosDeModalidades(): Promise<Map<string, { calculo: CalculoHonorarios; nombre: string }>> {
    if (dbConnected && pool) {
      try {
        // Incluye las inactivas: un caso con una modalidad ya desactivada sigue calculándose y mostrando su nombre.
        const [rows] = await pool.query("SELECT codigo, nombre, calculo FROM modalidades_honorarios");
        return new Map((rows as any[]).map(r => [String(r.codigo), { calculo: r.calculo as CalculoHonorarios, nombre: String(r.nombre) }]));
      } catch {
        return new Map();
      }
    }
    return new Map(defaultModalidadesHonorarios.map(m => [m.codigo, { calculo: m.calculo, nombre: m.nombre }]));
  }

  /**
   * Comprobantes de cada caso (por idCaso o, en notas sin idCaso, por la factura que referencian) y las
   * cuentas por cobrar de esas facturas. Todo acotado a la empresa.
   */
  async function datosFinancierosDeCasos(idCompania: number, idsCaso: number[]): Promise<{ comprobantes: Map<number, ComprobanteCaso[]>; cuentas: CuentaCobrarCaso[]; consultas: Map<number, number> }> {
    const comprobantes = new Map<number, ComprobanteCaso[]>();
    const consultas = new Map<number, number>();
    let cuentas: CuentaCobrarCaso[] = [];
    if (idsCaso.length === 0) return { comprobantes, cuentas, consultas };
    let filas: Array<ComprobanteCaso & { idCaso: number | null }>;
    if (dbConnected && pool) {
      // subtotal = venta neta sin IVA (ya descontados los descuentos): total − IVA.
      const [rows] = await pool.query(
        `SELECT id_factura AS id, consecutivo, tipoDocumento, fechaEmision, total, subtotal, estado, idFacturaReferencia, idCaso
           FROM facturas
          WHERE idCompania = ? AND (idCaso IN (?) OR idFacturaReferencia IN (SELECT b.id_factura FROM facturas b WHERE b.idCompania = ? AND b.idCaso IN (?)))`,
        [idCompania, idsCaso, idCompania, idsCaso]
      );
      filas = (rows as any[]).map(r => ({ ...r, total: Number(r.total), subtotal: Number(r.subtotal), fechaEmision: String(r.fechaEmision) }));
    } else {
      const base = new Set(localFacturas.filter(f => f.idCompania === idCompania && f.idCaso != null && idsCaso.includes(f.idCaso)).map(f => f.id));
      filas = localFacturas
        .filter(f => f.idCompania === idCompania && ((f.idCaso != null && idsCaso.includes(f.idCaso)) || (f.idFacturaReferencia != null && base.has(f.idFacturaReferencia))))
        .map(f => ({ id: f.id, consecutivo: f.consecutivo, tipoDocumento: f.tipoDocumento, fechaEmision: f.fechaEmision, total: f.total, subtotal: f.subtotal, estado: f.estado, idFacturaReferencia: f.idFacturaReferencia, idCaso: f.idCaso ?? null }));
    }
    const casoDeFactura = new Map(filas.filter(f => f.idCaso != null).map(f => [f.id, f.idCaso as number]));
    for (const f of filas) {
      const idCaso = f.idCaso ?? (f.idFacturaReferencia != null ? casoDeFactura.get(f.idFacturaReferencia) : undefined);
      if (idCaso == null || !idsCaso.includes(idCaso)) continue;
      const { idCaso: _omitido, ...comprobante } = f;
      comprobantes.set(idCaso, [...(comprobantes.get(idCaso) || []), comprobante]);
    }
    const idsFactura = filas.map(f => f.id);
    if (idsFactura.length > 0) {
      if (dbConnected && pool) {
        const [rows] = await pool.query("SELECT idFactura, saldoPendiente, estado FROM cuentas_cobrar WHERE idCompania = ? AND idFactura IN (?)", [idCompania, idsFactura]);
        cuentas = (rows as any[]).map(r => ({ idFactura: r.idFactura, saldoPendiente: Number(r.saldoPendiente), estado: r.estado }));
      } else {
        cuentas = localCuentasCobrar
          .filter(c => c.idCompania === idCompania && idsFactura.includes(c.idFactura))
          .map(c => ({ idFactura: c.idFactura, saldoPendiente: Number(c.saldoPendiente), estado: c.estado }));
      }
    }

    // Consultas por facturar (modalidad por consulta): citas COMPLETADA del caso sin factura vigente ligada por idCita.
    let citas: Array<{ id: number; idCaso: number; estadoCita: string }>;
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT id, idCaso, estadoCita FROM citas WHERE idCompania = ? AND idCaso IN (?) AND estadoCita = 'COMPLETADA'", [idCompania, idsCaso]);
      citas = rows as any[];
    } else {
      citas = localCitas
        .filter(c => c.idCompania === idCompania && c.idCaso != null && idsCaso.includes(c.idCaso) && c.estadoCita === "COMPLETADA")
        .map(c => ({ id: c.id, idCaso: c.idCaso as number, estadoCita: c.estadoCita }));
    }
    if (citas.length > 0) {
      const idsCita = citas.map(c => c.id);
      let facturasDeCitas: Array<{ idCita: number | null; tipoDocumento: string; estado: string }>;
      if (dbConnected && pool) {
        const [rows] = await pool.query("SELECT idCita, tipoDocumento, estado FROM facturas WHERE idCompania = ? AND idCita IN (?)", [idCompania, idsCita]);
        facturasDeCitas = rows as any[];
      } else {
        facturasDeCitas = localFacturas.filter(f => f.idCompania === idCompania && f.idCita != null && idsCita.includes(f.idCita));
      }
      for (const idCaso of new Set(citas.map(c => c.idCaso))) {
        consultas.set(idCaso, contarConsultasPorFacturar(citas.filter(c => c.idCaso === idCaso), facturasDeCitas));
      }
    }
    return { comprobantes, cuentas, consultas };
  }

  async function fetchCasos(filtro: { idCompania?: number; idCaso?: number; soloAbiertos?: boolean }): Promise<CasoLegal[]> {
    if (dbConnected && pool) {
      const condiciones: string[] = [];
      const params: any[] = [];
      if (filtro.idCompania != null) { condiciones.push("idCompania = ?"); params.push(filtro.idCompania); }
      if (filtro.idCaso != null) { condiciones.push("id = ?"); params.push(filtro.idCaso); }
      if (filtro.soloAbiertos) condiciones.push("estado = 'ABIERTO'");
      const where = condiciones.length ? ` WHERE ${condiciones.join(" AND ")}` : "";
      const [rows] = await pool.query(`SELECT * FROM casos_legales${where} ORDER BY id DESC`, params);
      const casos = rows as any[];
      if (casos.length === 0) return [];
      const idsCaso = casos.map(c => c.id);
      const [docRows] = await pool.query("SELECT * FROM documentos_caso WHERE idCaso IN (?) ORDER BY id", [idsCaso]);
      const [actRows] = await pool.query("SELECT * FROM actuaciones_caso WHERE idCaso IN (?) ORDER BY fecha, id", [idsCaso]);
      const finanzas = await finanzasPorEmpresa(casos);
      const calculos = await calculosDeModalidades();
      return casos.map(c => formatearCaso(c, docRows as DocumentoCaso[], actRows as any[], finanzas.comprobantes.get(c.id) || [], finanzas.cuentas.get(c.idCompania) || [], calculos, finanzas.consultas.get(c.id) || 0));
    }
    const casos = localCasos
      .filter(c => (filtro.idCompania == null || c.idCompania === filtro.idCompania)
        && (filtro.idCaso == null || c.id === filtro.idCaso)
        && (!filtro.soloAbiertos || c.estado === 'ABIERTO'))
      .sort((a, b) => b.id - a.id);
    const finanzas = await finanzasPorEmpresa(casos);
    const calculos = await calculosDeModalidades();
    return casos.map(c => formatearCaso(c, localDocumentosCaso, localActuacionesCaso, finanzas.comprobantes.get(c.id) || [], finanzas.cuentas.get(c.idCompania) || [], calculos, finanzas.consultas.get(c.id) || 0));
  }

  // Agrupa por empresa (el recordatorio automático recorre casos de todas) para leer las finanzas acotadas a cada una.
  async function finanzasPorEmpresa(casos: Array<{ id: number; idCompania: number }>): Promise<{ comprobantes: Map<number, ComprobanteCaso[]>; cuentas: Map<number, CuentaCobrarCaso[]>; consultas: Map<number, number> }> {
    const comprobantes = new Map<number, ComprobanteCaso[]>();
    const cuentas = new Map<number, CuentaCobrarCaso[]>();
    const consultas = new Map<number, number>();
    for (const idCompania of new Set(casos.map(c => c.idCompania))) {
      const r = await datosFinancierosDeCasos(idCompania, casos.filter(c => c.idCompania === idCompania).map(c => c.id));
      r.comprobantes.forEach((v, k) => comprobantes.set(k, v));
      r.consultas.forEach((v, k) => consultas.set(k, v));
      cuentas.set(idCompania, r.cuentas);
    }
    return { comprobantes, cuentas, consultas };
  }

  // Motivos por los que un recordatorio no puede salir (sin correo, sin SMTP...): el envío manual
  // los devuelve como 400 y el proceso automático simplemente salta ese caso.
  class RecordatorioNoEnviable extends Error {}

  async function enviarRecordatorioCaso(caso: CasoLegal): Promise<NotificationLog> {
    const pendientes = caso.documentos.filter(d => d.estado === 'PENDIENTE');
    if (pendientes.length === 0) throw new RecordatorioNoEnviable("El caso no tiene documentos pendientes.");
    const company = await fetchCompanyById(caso.idCompania);
    if (!company) throw new RecordatorioNoEnviable("Empresa no encontrada.");
    let cliente: Patient | undefined;
    let smtpConfig: CompaniaSmtpConfig | undefined;
    if (dbConnected && pool) {
      const [pacienteRows] = await pool.query("SELECT * FROM pacientes WHERE id_paciente = ? AND idCompania = ?", [caso.idPaciente, caso.idCompania]);
      cliente = (pacienteRows as any[]).map(row => normalizeRow(row, 'id_paciente'))[0];
      const [smtpRows] = await pool.query("SELECT * FROM compania_smtp_config WHERE idCompania = ?", [caso.idCompania]);
      const smtpRow = (smtpRows as any[])[0];
      smtpConfig = smtpRow ? { ...smtpRow, activo: !!smtpRow.activo } : undefined;
    } else {
      cliente = localPatients.find(p => p.id === caso.idPaciente && p.idCompania === caso.idCompania);
      smtpConfig = localSmtpConfigs.find(s => s.idCompania === caso.idCompania);
    }
    if (!cliente) throw new RecordatorioNoEnviable("Cliente no encontrado.");
    if (!cliente.correoElectronico) throw new RecordatorioNoEnviable("El cliente no tiene un correo electrónico registrado.");
    if (!smtpConfig || !smtpConfig.activo) throw new RecordatorioNoEnviable("Las notificaciones SMTP no están activas para esta empresa.");

    const rendered = renderRecordatorioDocumentosEmail({ company, patient: cliente, caso, pendientes });
    await sendMail(smtpConfig, { to: cliente.correoElectronico, subject: rendered.subject, html: rendered.html, text: rendered.text });

    const enviadoEn = new Date().toISOString();
    const log: NotificationLog = {
      id: 0,
      idCompania: caso.idCompania,
      idCita: null,
      idConsulta: null,
      tipo: "DOCUMENTOS",
      destinatario: cliente.correoElectronico,
      asunto: rendered.subject,
      cuerpo: rendered.text,
      enviadoEn
    };
    if (dbConnected && pool) {
      await pool.query("UPDATE casos_legales SET ultimoRecordatorioEn = ? WHERE id = ?", [enviadoEn, caso.id]);
      const [result] = await pool.query(
        "INSERT INTO notification_logs (idCompania, idCita, idConsulta, tipo, destinatario, asunto, cuerpo, enviadoEn) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [log.idCompania, null, null, log.tipo, log.destinatario, log.asunto, log.cuerpo, log.enviadoEn]
      );
      log.id = (result as any).insertId;
    } else {
      localCasos = localCasos.map(c => c.id === caso.id ? { ...c, ultimoRecordatorioEn: enviadoEn } : c);
      log.id = Math.max(0, ...localLogs.map((item: any) => item.id)) + 1;
      localLogs.push(log as any);
    }
    return log;
  }

  let procesandoRecordatorios = false;
  async function procesarRecordatoriosCasos() {
    if (!dbConnected || !pool || procesandoRecordatorios) return;
    procesandoRecordatorios = true;
    try {
      const ahora = new Date();
      for (const caso of await fetchCasos({ soloAbiertos: true })) {
        // La empresa de plataforma no es una clínica: nunca se le envían recordatorios.
        if (esCompaniaPlataforma(caso.idCompania)) continue;
        const pendientes = caso.documentos.filter(d => d.estado === 'PENDIENTE').length;
        if (!tocaRecordatorio(caso, pendientes, ahora)) continue;
        try {
          await enviarRecordatorioCaso(caso);
        } catch (err) {
          // Un fallo no marca ultimoRecordatorioEn: se reintenta en la pasada siguiente.
          if (!(err instanceof RecordatorioNoEnviable)) console.error(`[Recordatorios] Falló el caso ${caso.id}:`, err);
        }
      }
    } catch (err) {
      console.error("[Recordatorios] No se pudo procesar la pasada:", err);
    } finally {
      procesandoRecordatorios = false;
    }
  }

  /** Catálogo de modalidades de honorarios (con BD: la tabla; sin BD: el respaldo). Lanza si falta la tabla. */
  async function listarModalidadesHonorarios(soloActivas: boolean): Promise<ModalidadHonorarios[]> {
    if (dbConnected && pool) {
      const [rows] = await pool.query(`SELECT codigo, nombre, descripcion, calculo, orden, activo FROM modalidades_honorarios ${soloActivas ? "WHERE activo = 1" : ""} ORDER BY orden, codigo`);
      return (rows as any[]).map(r => ({ codigo: String(r.codigo), nombre: String(r.nombre), descripcion: String(r.descripcion || ''), calculo: r.calculo as CalculoHonorarios, orden: Number(r.orden), activo: !!r.activo }));
    }
    return defaultModalidadesHonorarios.filter(m => !soloActivas || m.activo).sort((a, b) => a.orden - b.orden);
  }

  // Antes de las rutas /api/casos/:id para que "modalidades-honorarios" no se tome como un id.
  app.get("/api/casos/modalidades-honorarios", requireAuth, async (_req, res) => {
    try {
      res.json(await listarModalidadesHonorarios(true));
    } catch (err: any) {
      if (err?.code === "ER_NO_SUCH_TABLE") {
        return res.status(503).json({ error: "Las modalidades de honorarios no están disponibles: falta aplicar la migración docs/sql/2026-12-05-honorarios-y-actividades-iva.sql." });
      }
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.get("/api/casos", requireAuth, async (req, res) => {
    try {
      res.json(await fetchCasos({ idCompania: sessionOf(req).idCompania }));
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/casos", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      const b = req.body || {};
      const titulo = String(b.titulo || '').trim().slice(0, 150);
      const idPaciente = parseInt(b.idPaciente);
      const estado: CasoLegal['estado'] = b.estado === 'CERRADO' ? 'CERRADO' : 'ABIERTO';
      const recordatorioCadaDias = Number(b.recordatorioCadaDias);
      if (!titulo) return res.status(400).json({ error: "El título del caso es obligatorio." });
      // Honorarios pactados: opcionales; si vienen deben ser un monto válido (≥ 0, máx. 2 decimales).
      let honorariosPactados = b.honorariosPactados == null || String(b.honorariosPactados).trim() === '' ? null : Number(b.honorariosPactados);
      if (honorariosPactados !== null && (!Number.isFinite(honorariosPactados) || honorariosPactados < 0 || honorariosPactados > 9999999999999)) {
        return res.status(400).json({ error: "Los honorarios pactados deben ser un monto mayor o igual a cero." });
      }
      if (!Number.isInteger(recordatorioCadaDias) || recordatorioCadaDias < 0 || recordatorioCadaDias > 365) {
        return res.status(400).json({ error: "El recordatorio debe ser un número de días entre 0 y 365 (0 = sin recordatorio)." });
      }
      // id 0 o ausente = caso nuevo; un id > 0 debe ser de esta empresa (si no, 404: nunca se convierte en INSERT).
      const id = Number(b.id) || 0;
      const existente = id > 0 ? (await fetchCasos({ idCompania, idCaso: id }))[0] : undefined;
      if (id > 0 && !existente) return res.status(404).json({ error: "Caso no encontrado." });

      // Modalidad de honorarios: undefined = conservar (en edición); null o vacío = sin modalidad (como monto);
      // un código debe existir y estar activo (se tolera conservar el que el caso ya tenía aunque se haya desactivado).
      let modalidadHonorarios: string | null = existente?.modalidadHonorarios ?? null;
      if (b.modalidadHonorarios !== undefined) {
        const codigo = b.modalidadHonorarios === null || String(b.modalidadHonorarios).trim() === '' ? null : String(b.modalidadHonorarios).trim();
        if (codigo !== null && codigo !== (existente?.modalidadHonorarios ?? null)) {
          let activas: ModalidadHonorarios[];
          try {
            activas = await listarModalidadesHonorarios(true);
          } catch (err: any) {
            if (err?.code === "ER_NO_SUCH_TABLE") return res.status(503).json({ error: "Las modalidades de honorarios no están disponibles: falta aplicar la migración docs/sql/2026-12-05-honorarios-y-actividades-iva.sql." });
            throw err;
          }
          if (!activas.some(m => m.codigo === codigo)) return res.status(400).json({ error: "La modalidad de honorarios no existe o no está activa." });
        }
        modalidadHonorarios = codigo;
      }
      let honorariosIncluyenIva: boolean = existente?.honorariosIncluyenIva ?? true;
      if (b.honorariosIncluyenIva !== undefined && b.honorariosIncluyenIva !== null) {
        honorariosIncluyenIva = b.honorariosIncluyenIva === true || b.honorariosIncluyenIva === 1 || b.honorariosIncluyenIva === '1' || b.honorariosIncluyenIva === 'true';
      }
      // Sin cobro: no hay monto de honorarios que guardar.
      if (modalidadHonorarios !== null) {
        const calculos = await calculosDeModalidades();
        if (calculos.get(modalidadHonorarios)?.calculo === 'SIN_COBRO') honorariosPactados = null;
      }

      const cambiaCliente = !existente || existente.idPaciente !== idPaciente;
      if (existente && cambiaCliente) {
        const conComprobantes = dbConnected && pool
          ? ((await pool.query("SELECT 1 FROM facturas WHERE idCaso = ? AND idCompania = ? LIMIT 1", [existente.id, idCompania]))[0] as any[]).length > 0
          : localFacturas.some(f => f.idCaso === existente.id && f.idCompania === idCompania);
        if (conComprobantes) return res.status(409).json({ error: "El caso ya tiene comprobantes; no se puede pasar a otro cliente." });
      }
      // El cliente debe estar activo solo al crear o al cambiar de cliente: un caso de un cliente ya
      // eliminado se puede seguir cerrando y editando.
      if (cambiaCliente) {
        const clienteValido = dbConnected && pool
          ? ((await pool.query("SELECT id_paciente FROM pacientes WHERE id_paciente = ? AND idCompania = ? AND activo = 1", [idPaciente, idCompania]))[0] as any[]).length > 0
          : localPatients.some(p => p.id === idPaciente && p.idCompania === idCompania && p.activo !== false);
        if (!clienteValido) return res.status(400).json({ error: "Seleccione un cliente válido de la empresa." });
      }

      const datos = {
        idPaciente,
        numeroExpediente: String(b.numeroExpediente || '').trim().slice(0, 60),
        titulo,
        materia: String(b.materia || '').trim().slice(0, 100),
        estado,
        ubicacionFisica: String(b.ubicacionFisica || '').trim().slice(0, 150),
        recordatorioCadaDias,
        notas: String(b.notas || ''),
        juzgado: String(b.juzgado || '').trim().slice(0, 150),
        contraparte: String(b.contraparte || '').trim().slice(0, 150),
        honorariosPactados,
        modalidadHonorarios,
        honorariosIncluyenIva
      };
      let idCaso: number;
      if (dbConnected && pool) {
        if (existente) {
          await pool.query(
            "UPDATE casos_legales SET idPaciente = ?, numeroExpediente = ?, titulo = ?, materia = ?, estado = ?, ubicacionFisica = ?, recordatorioCadaDias = ?, notas = ?, juzgado = ?, contraparte = ?, honorariosPactados = ?, modalidadHonorarios = ?, honorariosIncluyenIva = ? WHERE id = ? AND idCompania = ?",
            [datos.idPaciente, datos.numeroExpediente, datos.titulo, datos.materia, datos.estado, datos.ubicacionFisica, datos.recordatorioCadaDias, datos.notas, datos.juzgado, datos.contraparte, datos.honorariosPactados, datos.modalidadHonorarios, datos.honorariosIncluyenIva ? 1 : 0, existente.id, idCompania]
          );
          idCaso = existente.id;
        } else {
          const [result] = await pool.query(
            "INSERT INTO casos_legales (idCompania, idPaciente, numeroExpediente, titulo, materia, estado, ubicacionFisica, recordatorioCadaDias, notas, juzgado, contraparte, honorariosPactados, modalidadHonorarios, honorariosIncluyenIva, creadoEn) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [idCompania, datos.idPaciente, datos.numeroExpediente, datos.titulo, datos.materia, datos.estado, datos.ubicacionFisica, datos.recordatorioCadaDias, datos.notas, datos.juzgado, datos.contraparte, datos.honorariosPactados, datos.modalidadHonorarios, datos.honorariosIncluyenIva ? 1 : 0, new Date().toISOString()]
          );
          idCaso = (result as any).insertId;
        }
      } else if (existente) {
        localCasos = localCasos.map(c => c.id === existente.id ? { ...c, ...datos } : c);
        idCaso = existente.id;
      } else {
        idCaso = Math.max(0, ...localCasos.map(c => c.id)) + 1;
        localCasos.push({ id: idCaso, idCompania, ...datos, ultimoRecordatorioEn: null, creadoEn: new Date().toISOString() });
      }
      res.json((await fetchCasos({ idCompania, idCaso }))[0]);
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.delete("/api/casos/:id", requireAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (!Number.isInteger(id)) return res.status(404).json({ error: "Caso no encontrado." });
      const idCompania = sessionOf(req).idCompania;
      const MENSAJE_CON_COMPROBANTES = "Este caso tiene comprobantes emitidos; ciérrelo en lugar de eliminarlo.";
      if (dbConnected && pool) {
        const [conFacturas] = await pool.query("SELECT 1 FROM facturas WHERE idCaso = ? AND idCompania = ? LIMIT 1", [id, idCompania]);
        if ((conFacturas as any[]).length > 0) return res.status(409).json({ error: MENSAJE_CON_COMPROBANTES });
        // documentos_caso y actuaciones_caso se borran en cascada (FK)
        await pool.query("DELETE FROM casos_legales WHERE id = ? AND idCompania = ?", [id, idCompania]);
      } else if (localCasos.some(c => c.id === id && c.idCompania === idCompania)) {
        if (localFacturas.some(f => f.idCaso === id && f.idCompania === idCompania)) return res.status(409).json({ error: MENSAJE_CON_COMPROBANTES });
        localCasos = localCasos.filter(c => c.id !== id);
        localDocumentosCaso = localDocumentosCaso.filter(d => d.idCaso !== id);
        localActuacionesCaso = localActuacionesCaso.filter(a => a.idCaso !== id);
      }
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/casos/:id/documentos", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      const idCaso = parseInt(req.params.id);
      const caso = (await fetchCasos({ idCompania, idCaso }))[0];
      if (!caso) return res.status(404).json({ error: "Caso no encontrado." });
      const b = req.body || {};
      const nombre = String(b.nombre || '').trim().slice(0, 150);
      if (!nombre) return res.status(400).json({ error: "El nombre del documento es obligatorio." });
      // Fecha real (rechaza 2026-02-31, no solo el formato).
      const esFecha = (v: any) => esFechaYmdReal(v);
      if (b.fechaLimite && !esFecha(b.fechaLimite)) return res.status(400).json({ error: "La fecha límite no es válida." });
      if (b.fechaRecibido && !esFecha(b.fechaRecibido)) return res.status(400).json({ error: "La fecha de recibido no es válida." });
      const estado: DocumentoCaso['estado'] = b.estado === 'RECIBIDO' ? 'RECIBIDO' : 'PENDIENTE';
      const datos = {
        nombre,
        estado,
        folio: String(b.folio || '').trim().slice(0, 60),
        fechaLimite: esFecha(b.fechaLimite) ? b.fechaLimite as string : null,
        fechaRecibido: estado === 'RECIBIDO' ? (esFecha(b.fechaRecibido) ? b.fechaRecibido as string : fechaCR()) : null,
        notas: String(b.notas || '')
      };
      const existente = caso.documentos.find(d => d.id === parseInt(b.id));
      if (dbConnected && pool) {
        if (existente) {
          await pool.query(
            "UPDATE documentos_caso SET nombre = ?, estado = ?, folio = ?, fechaLimite = ?, fechaRecibido = ?, notas = ? WHERE id = ? AND idCaso = ?",
            [datos.nombre, datos.estado, datos.folio, datos.fechaLimite, datos.fechaRecibido, datos.notas, existente.id, idCaso]
          );
        } else {
          await pool.query(
            "INSERT INTO documentos_caso (idCaso, nombre, estado, folio, fechaLimite, fechaRecibido, notas) VALUES (?, ?, ?, ?, ?, ?, ?)",
            [idCaso, datos.nombre, datos.estado, datos.folio, datos.fechaLimite, datos.fechaRecibido, datos.notas]
          );
        }
      } else if (existente) {
        localDocumentosCaso = localDocumentosCaso.map(d => d.id === existente.id ? { ...d, ...datos } : d);
      } else {
        localDocumentosCaso.push({ id: Math.max(0, ...localDocumentosCaso.map(d => d.id)) + 1, idCaso, ...datos });
      }
      res.json((await fetchCasos({ idCompania, idCaso }))[0]);
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.delete("/api/documentos-caso/:id", requireAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const idCompania = sessionOf(req).idCompania;
      if (dbConnected && pool) {
        await pool.query(
          "DELETE d FROM documentos_caso d JOIN casos_legales c ON c.id = d.idCaso WHERE d.id = ? AND c.idCompania = ?",
          [id, idCompania]
        );
      } else {
        const doc = localDocumentosCaso.find(d => d.id === id);
        if (doc && localCasos.some(c => c.id === doc.idCaso && c.idCompania === idCompania)) {
          localDocumentosCaso = localDocumentosCaso.filter(d => d.id !== id);
        }
      }
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Actuaciones, audiencias y plazos del expediente.
  app.post("/api/casos/:id/actuaciones", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      const idCaso = parseInt(req.params.id);
      if (!Number.isInteger(idCaso)) return res.status(404).json({ error: "Caso no encontrado." });
      const caso = (await fetchCasos({ idCompania, idCaso }))[0];
      if (!caso) return res.status(404).json({ error: "Caso no encontrado." });
      const b = req.body || {};
      const tipo = String(b.tipo || 'ACTUACION');
      if (tipo !== 'ACTUACION' && tipo !== 'AUDIENCIA' && tipo !== 'PLAZO') {
        return res.status(400).json({ error: "El tipo debe ser ACTUACION, AUDIENCIA o PLAZO." });
      }
      const fecha = String(b.fecha || '');
      if (!esFechaYmdReal(fecha)) return res.status(400).json({ error: "La fecha no es válida (use el formato AAAA-MM-DD)." });
      const hora = b.hora == null || String(b.hora).trim() === '' ? null : String(b.hora).trim();
      if (hora !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return res.status(400).json({ error: "La hora no es válida (use el formato HH:MM)." });
      const descripcion = String(b.descripcion || '').trim().slice(0, 2000);
      if (!descripcion) return res.status(400).json({ error: "La descripción es obligatoria." });
      const datos = { tipo: tipo as ActuacionCaso['tipo'], fecha, hora, descripcion, cumplida: b.cumplida === true || b.cumplida === 1 };
      const existente = caso.actuaciones.find(a => a.id === parseInt(b.id));
      if (dbConnected && pool) {
        if (existente) {
          await pool.query(
            "UPDATE actuaciones_caso SET tipo = ?, fecha = ?, hora = ?, descripcion = ?, cumplida = ? WHERE id = ? AND idCaso = ?",
            [datos.tipo, datos.fecha, datos.hora, datos.descripcion, datos.cumplida ? 1 : 0, existente.id, idCaso]
          );
        } else {
          await pool.query(
            "INSERT INTO actuaciones_caso (idCaso, tipo, fecha, hora, descripcion, cumplida, creadoPor, creadoEn) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            [idCaso, datos.tipo, datos.fecha, datos.hora, datos.descripcion, datos.cumplida ? 1 : 0, sessionOf(req).userId ?? null, new Date().toISOString()]
          );
        }
      } else if (existente) {
        localActuacionesCaso = localActuacionesCaso.map(a => a.id === existente.id ? { ...a, ...datos } : a);
      } else {
        localActuacionesCaso.push({ id: Math.max(0, ...localActuacionesCaso.map(a => a.id)) + 1, idCaso, ...datos, creadoEn: new Date().toISOString() });
      }
      res.json((await fetchCasos({ idCompania, idCaso }))[0]);
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.delete("/api/actuaciones-caso/:id", requireAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      if (!Number.isInteger(id)) return res.status(404).json({ error: "Actuación no encontrada." });
      const idCompania = sessionOf(req).idCompania;
      if (dbConnected && pool) {
        await pool.query(
          "DELETE a FROM actuaciones_caso a JOIN casos_legales c ON c.id = a.idCaso WHERE a.id = ? AND c.idCompania = ?",
          [id, idCompania]
        );
      } else {
        const act = localActuacionesCaso.find(a => a.id === id);
        if (act && localCasos.some(c => c.id === act.idCaso && c.idCompania === idCompania)) {
          localActuacionesCaso = localActuacionesCaso.filter(a => a.id !== id);
        }
      }
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/casos/:id/recordatorio", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      const idCaso = parseInt(req.params.id);
      const caso = (await fetchCasos({ idCompania, idCaso }))[0];
      if (!caso) return res.status(404).json({ error: "Caso no encontrado." });
      const log = await enviarRecordatorioCaso(caso);
      res.json({ log, caso: (await fetchCasos({ idCompania, idCaso }))[0] });
    } catch (err: any) {
      if (err instanceof RecordatorioNoEnviable) return res.status(400).json({ error: mensajeErrorPublico(err) });
      console.error("Error enviando recordatorio de documentos:", err);
      res.status(500).json({ error: mensajeErrorPublico(err) || "No se pudo enviar el recordatorio." });
    }
  });

  app.get("/api/plantillas-dieta", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      if (dbConnected && pool) {
        const [rows] = await pool.query("SELECT * FROM plantillas_dieta WHERE idCompania = ?", [session.idCompania]);
        res.json(rows);
      } else {
        res.json(localPlantillasDieta.filter(p => p.idCompania === session.idCompania));
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/plantillas-dieta", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      if (session.rol !== "Administrador" && !isSaasAdmin(session)) {
        return res.status(403).json({ error: "Solo un Administrador puede modificar las plantillas de dieta de la empresa." });
      }
      const p = req.body;
      p.idCompania = session.idCompania;
      const caloriaMin = parseInt(p.caloriaMin);
      const caloriaMax = parseInt(p.caloriaMax);
      if (!Number.isFinite(caloriaMin) || !Number.isFinite(caloriaMax) || caloriaMin < 0 || caloriaMax <= caloriaMin) {
        return res.status(400).json({ error: "El rango de calorías no es válido (el máximo debe ser mayor que el mínimo)." });
      }
      p.caloriaMin = caloriaMin;
      p.caloriaMax = caloriaMax;
      const parsePct = (v: any): number | null => {
        if (v == null || String(v).trim() === '') return null;
        const n = parseInt(v);
        return Number.isFinite(n) ? n : null;
      };
      p.carbohidratosPct = parsePct(p.carbohidratosPct);
      p.proteinasPct = parsePct(p.proteinasPct);
      p.grasasPct = parsePct(p.grasasPct);
      const pctValores = [p.carbohidratosPct, p.proteinasPct, p.grasasPct];
      if (pctValores.some(v => v != null && (v < 0 || v > 100))) {
        return res.status(400).json({ error: "Cada porcentaje debe estar entre 0 y 100." });
      }
      if (pctValores.every(v => v != null) && pctValores.reduce((s, v) => s + (v as number), 0) !== 100) {
        return res.status(400).json({ error: "Carbohidratos + proteínas + grasas deben sumar 100% cuando los tres tienen valor." });
      }
      if (dbConnected && pool) {
        if (p.id) {
          const [exists] = await pool.query("SELECT id FROM plantillas_dieta WHERE id = ? AND idCompania = ?", [p.id, parseInt(p.idCompania)]);
          if ((exists as any).length > 0) {
            await pool.query(
              "UPDATE plantillas_dieta SET idCompania = ?, nombre = ?, direccion = ?, caloriaMin = ?, caloriaMax = ?, carbohidratosPct = ?, proteinasPct = ?, grasasPct = ?, desayuno = ?, meriendaManana = ?, almuerzo = ?, meriendaTarde = ?, cena = ?, indicaciones = ? WHERE id = ?",
              [parseInt(p.idCompania), p.nombre, p.direccion, p.caloriaMin, p.caloriaMax, p.carbohidratosPct, p.proteinasPct, p.grasasPct, p.desayuno || '', p.meriendaManana || '', p.almuerzo || '', p.meriendaTarde || '', p.cena || '', p.indicaciones || '', p.id]
            );
            return res.json(p);
          }
        }
        const [result] = await pool.query(
          "INSERT INTO plantillas_dieta (idCompania, nombre, direccion, caloriaMin, caloriaMax, carbohidratosPct, proteinasPct, grasasPct, desayuno, meriendaManana, almuerzo, meriendaTarde, cena, indicaciones) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          [parseInt(p.idCompania), p.nombre, p.direccion, p.caloriaMin, p.caloriaMax, p.carbohidratosPct, p.proteinasPct, p.grasasPct, p.desayuno || '', p.meriendaManana || '', p.almuerzo || '', p.meriendaTarde || '', p.cena || '', p.indicaciones || '']
        );
        p.id = (result as any).insertId;
        res.json(p);
      } else {
        if (p.id) {
          localPlantillasDieta = localPlantillasDieta.map(item => item.id === p.id ? p : item);
        } else {
          p.id = Math.max(0, ...localPlantillasDieta.map(item => item.id)) + 1;
          localPlantillasDieta.push(p);
        }
        res.json(p);
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.delete("/api/plantillas-dieta/:id", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      if (session.rol !== "Administrador" && !isSaasAdmin(session)) {
        return res.status(403).json({ error: "Solo un Administrador puede modificar las plantillas de dieta de la empresa." });
      }
      const id = parseInt(req.params.id);
      const idCompania = session.idCompania;
      if (dbConnected && pool) {
        await pool.query("DELETE FROM plantillas_dieta WHERE id = ? AND idCompania = ?", [id, idCompania]);
        res.json({ success: true });
      } else {
        localPlantillasDieta = localPlantillasDieta.filter(item => !(item.id === id && item.idCompania === idCompania));
        res.json({ success: true });
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // 10. Servicios (catálogo de servicios/tarifas por empresa, con IVA opcional
  // por servicio que cae al ivaPorDefecto de la empresa cuando es NULL)
  // MySQL devuelve TINYINT(1) como 0/1: `precioVariable` se expone siempre como boolean.
  // `especialidad`: null = aplica a todas las especialidades de la clínica.
  const servicioParaCliente = (row: any) => ({ ...normalizeRow(row, 'id_servicio'), precioVariable: !!row.precioVariable, especialidad: normalizarEspecialidad(row.especialidad) });

  app.get("/api/servicios", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      if (dbConnected && pool) {
        const [rows] = await pool.query("SELECT * FROM servicios WHERE idCompania = ?", [session.idCompania]);
        res.json((rows as any[]).map(servicioParaCliente));
      } else {
        res.json(localServicios.filter(s => s.idCompania === session.idCompania));
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/servicios", requireAuth, async (req, res) => {
    try {
      const s = req.body;
      s.idCompania = sessionOf(req).idCompania;
      const tipo = s.tipo === 'ARTICULO' ? 'ARTICULO' : 'SERVICIO';
      const stockMinimo = tipo === 'ARTICULO' && s.stockMinimo != null && String(s.stockMinimo).trim() !== '' ? parseInt(s.stockMinimo) : null;
      const costoUnitario = tipo === 'ARTICULO' && s.costoUnitario != null && String(s.costoUnitario).trim() !== '' ? parseFloat(s.costoUnitario) : null;
      const codigoBarras = tipo === 'ARTICULO' ? (s.codigoBarras || null) : null;
      // La modalidad solo aplica a SERVICIO; un ARTICULO siempre queda en 'AMBOS'. Valor ausente/ inválido => 'AMBOS'.
      const modalidad = tipo === 'SERVICIO' ? normalizarModalidad(s.modalidad) : 'AMBOS';
      // Precio variable: el monto (sin IVA; el sistema suma el IVA) se digita al facturar; el precio del catálogo queda en 0.
      // Solo aplica a SERVICIO: un ARTICULO maneja existencias y precio fijo.
      const precioVariable = s.precioVariable === true || s.precioVariable === 1 || s.precioVariable === '1';
      if (precioVariable && tipo === 'ARTICULO') {
        return res.status(400).json({ error: "El precio variable solo aplica a servicios, no a artículos (los artículos manejan existencias y precio fijo)." });
      }
      const precioGuardar = precioVariable ? 0 : parseFloat(s.precio);
      s.precio = precioGuardar;
      s.precioVariable = precioVariable;

      // CABYS: 13 dígitos Y que exista en el catálogo de Hacienda (antes solo se miraba el formato,
      // y un código inexistente hacía que Hacienda rechazara después el comprobante).
      const codigoCabys = s.codigoCabys != null && String(s.codigoCabys).trim() !== "" ? String(s.codigoCabys).trim() : null;
      s.codigoCabys = codigoCabys;
      let avisoCabys: string | undefined;
      // Desactivar un servicio ya existente no se bloquea por datos viejos (no se va a facturar):
      // las validaciones corren al crearlo, editarlo o volver a activarlo.
      // id 0 o ausente = servicio nuevo (el id lo asigna el servidor); un id > 0 debe ser de esta empresa.
      const idServicio = Number(s.id) || 0;
      const soloDesactiva = idServicio > 0 && s.activo === false;
      if (codigoCabys && !soloDesactiva) {
        if (!/^\d{13}$/.test(codigoCabys)) return res.status(400).json({ error: "El código CABYS debe tener 13 dígitos." });
        const verificado = await verificarCabys(codigoCabys);
        if (verificado.estado === "NO_EXISTE") {
          return res.status(400).json({ error: `El código CABYS ${codigoCabys} no existe en el catálogo de Hacienda. Búsquelo por descripción.` });
        }
        if (verificado.estado === "SIN_RESPUESTA") {
          avisoCabys = "El servicio se guardó, pero no se pudo verificar el código CABYS con Hacienda en este momento. Se volverá a verificar al facturar.";
        }
      }
      // Unidad de medida: del catálogo de Hacienda y coherente con el tipo de CABYS (servicio/mercancía).
      const [pFact, catalogoFact] = await Promise.all([parametrosFacturacion(), catalogosHacienda()]);
      const unidadGuardar = String(s.unidadMedida ?? "").trim() || unidadPorOmision(esMercanciaDeServicio(codigoCabys, tipo), pFact);
      const errUnidad = errorUnidadDeServicio(unidadGuardar, codigoCabys, tipo, String(s.nombre ?? ""), pFact, catalogoFact);
      if (errUnidad && !soloDesactiva) return res.status(400).json({ error: errUnidad });
      s.unidadMedida = unidadGuardar;
      // El aviso viaja en la respuesta junto al servicio guardado.
      const responder = (servicio: any) => res.json(avisoCabys ? { ...servicio, aviso: avisoCabys } : servicio);

      // Especialidad del servicio: null (aplica a todas) o una de las de la clínica. undefined = conservar la guardada.
      let especialidadServicio: string | null | undefined = undefined;
      if (s.especialidad !== undefined) {
        especialidadServicio = normalizarEspecialidad(s.especialidad);
        if (especialidadServicio) {
          const listaClinica = (await fetchCompanyById(s.idCompania))?.especialidades ?? [];
          if (!listaClinica.includes(especialidadServicio)) {
            return res.status(400).json({ error: "La especialidad no es válida para esta clínica." });
          }
        }
      }
      const servicioConEspecialidad = await columnaExiste("servicios", "especialidad");

      if (dbConnected && pool) {
        if (idServicio > 0) {
          // Scoped by idCompania too — see comment on the equivalent usuarios check above.
          // `stock` NUNCA se toca aquí — solo POST /api/servicios/:id/ajustar-stock puede
          // cambiarlo, para que cada cambio de existencias quede en movimientos_inventario en
          // vez de poder sobreescribirse en silencio desde este formulario genérico.
          const [exists] = await pool.query("SELECT id_servicio FROM servicios WHERE id_servicio = ? AND idCompania = ?", [idServicio, s.idCompania]);
          if ((exists as any).length === 0) return res.status(404).json({ error: "Servicio no encontrado." });
          const actualizaEspecialidad = servicioConEspecialidad && especialidadServicio !== undefined;
          await pool.query(
            `UPDATE servicios SET idCompania = ?, nombre = ?, precio = ?, porcentajeIva = ?, duracionMinutos = ?, codigoCabys = ?, unidadMedida = ?, activo = ?, tipo = ?, stockMinimo = ?, costoUnitario = ?, codigoBarras = ?, modalidad = ?, precioVariable = ?${actualizaEspecialidad ? ", especialidad = ?" : ""} WHERE id_servicio = ? AND idCompania = ?`,
            [s.idCompania, s.nombre, precioGuardar, s.porcentajeIva != null ? parseFloat(s.porcentajeIva) : null, parseInt(s.duracionMinutos) || 0, codigoCabys, unidadGuardar, s.activo ? 1 : 0, tipo, stockMinimo, costoUnitario, codigoBarras, modalidad, precioVariable ? 1 : 0, ...(actualizaEspecialidad ? [especialidadServicio] : []), idServicio, s.idCompania]
          );
          const [refreshed] = await pool.query("SELECT * FROM servicios WHERE id_servicio = ?", [idServicio]);
          return responder(servicioParaCliente((refreshed as any[])[0]));
        }

        const stockInicial = tipo === 'ARTICULO' ? (parseInt(s.stock) || 0) : null;
        const [result] = await pool.query(
          `INSERT INTO servicios (idCompania, nombre, precio, porcentajeIva, duracionMinutos, codigoCabys, unidadMedida, activo, tipo, stock, stockMinimo, costoUnitario, codigoBarras, modalidad, precioVariable${servicioConEspecialidad ? ", especialidad" : ""}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?${servicioConEspecialidad ? ", ?" : ""})`,
          [parseInt(s.idCompania), s.nombre, precioGuardar, s.porcentajeIva != null ? parseFloat(s.porcentajeIva) : null, parseInt(s.duracionMinutos) || 0, codigoCabys, unidadGuardar, s.activo === false ? 0 : 1, tipo, stockInicial, stockMinimo, costoUnitario, codigoBarras, modalidad, precioVariable ? 1 : 0, ...(servicioConEspecialidad ? [especialidadServicio ?? null] : [])]
        );
        s.id = (result as any).insertId;

        if (tipo === 'ARTICULO' && stockInicial) {
          await pool.query(
            "INSERT INTO movimientos_inventario (idCompania, idServicio, tipo, cantidad, stockResultante, referencia, notas, creadoPor, creadoEn) VALUES (?, ?, 'AJUSTE', ?, ?, ?, ?, ?, ?)",
            [s.idCompania, s.id, stockInicial, stockInicial, null, 'Existencia inicial', null, new Date().toISOString()]
          );
        }

        const [created] = await pool.query("SELECT * FROM servicios WHERE id_servicio = ?", [s.id]);
        responder(servicioParaCliente((created as any[])[0]));
      } else {
        s.tipo = tipo;
        s.stockMinimo = stockMinimo;
        s.costoUnitario = costoUnitario;
        s.codigoBarras = codigoBarras;
        s.modalidad = modalidad;
        if (idServicio > 0) {
          const existente = localServicios.find(item => item.id === idServicio && item.idCompania === s.idCompania);
          if (!existente) return res.status(404).json({ error: "Servicio no encontrado." });
          s.especialidad = especialidadServicio !== undefined ? especialidadServicio : (existente.especialidad ?? null);
          s.id = idServicio;
          s.stock = existente.stock; // igual que en modo MySQL: el stock no se toca aquí
          localServicios = localServicios.map(item => item.id === idServicio ? s : item);
        } else {
          s.id = Math.max(0, ...localServicios.map(item => item.id)) + 1;
          s.especialidad = especialidadServicio ?? null;
          s.stock = tipo === 'ARTICULO' ? (parseInt(s.stock) || 0) : null;
          localServicios.push(s);
        }
        responder(s);
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Ajuste manual de existencias (conteo físico, merma, corrección) — el único camino para
  // cambiar `stock` en un ARTICULO ya creado, así que cada cambio queda en
  // movimientos_inventario con motivo y usuario. `nuevoStock` es el valor absoluto resultante
  // (no un delta), para que la UI muestre "existencias actuales" y no tenga que rastrear el
  // último valor conocido.
  app.post("/api/servicios/:id/ajustar-stock", requireAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const session = sessionOf(req);
      const nuevoStock = parseInt(req.body.nuevoStock);
      const notas = req.body.notas ? String(req.body.notas).slice(0, 255) : null;
      if (!Number.isFinite(nuevoStock) || nuevoStock < 0) {
        return res.status(400).json({ error: "La nueva existencia debe ser un número entero mayor o igual a cero." });
      }

      if (dbConnected && pool) {
        const connection = await pool.getConnection();
        try {
          await connection.beginTransaction();
          const [rows] = await connection.query("SELECT * FROM servicios WHERE id_servicio = ? AND idCompania = ? FOR UPDATE", [id, session.idCompania]);
          const servicio = (rows as any[]).map(row => normalizeRow(row, 'id_servicio'))[0];
          if (!servicio) {
            await connection.rollback();
            return res.status(404).json({ error: "Artículo no encontrado." });
          }
          if (servicio.tipo !== 'ARTICULO') {
            await connection.rollback();
            return res.status(400).json({ error: "Solo los artículos (no los servicios) tienen existencias." });
          }
          const stockAnterior = servicio.stock || 0;
          const delta = nuevoStock - stockAnterior;

          await connection.query("UPDATE servicios SET stock = ? WHERE id_servicio = ?", [nuevoStock, id]);
          if (delta !== 0) {
            await connection.query(
              "INSERT INTO movimientos_inventario (idCompania, idServicio, tipo, cantidad, stockResultante, referencia, notas, creadoPor, creadoEn) VALUES (?, ?, 'AJUSTE', ?, ?, ?, ?, ?, ?)",
              [session.idCompania, id, delta, nuevoStock, null, notas, null, new Date().toISOString()]
            );
          }
          await connection.commit();
          res.json({ id, stock: nuevoStock });
        } catch (err) {
          await connection.rollback();
          throw err;
        } finally {
          connection.release();
        }
      } else {
        const servicio = localServicios.find(s => s.id === id && s.idCompania === session.idCompania);
        if (!servicio) return res.status(404).json({ error: "Artículo no encontrado." });
        if (servicio.tipo !== 'ARTICULO') return res.status(400).json({ error: "Solo los artículos (no los servicios) tienen existencias." });
        servicio.stock = nuevoStock;
        res.json({ id, stock: nuevoStock });
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.get("/api/movimientos-inventario", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      const idServicio = req.query.idServicio ? parseInt(req.query.idServicio as string) : null;
      if (dbConnected && pool) {
        const [rows] = idServicio
          ? await pool.query("SELECT * FROM movimientos_inventario WHERE idCompania = ? AND idServicio = ? ORDER BY id DESC LIMIT 200", [session.idCompania, idServicio])
          : await pool.query("SELECT * FROM movimientos_inventario WHERE idCompania = ? ORDER BY id DESC LIMIT 200", [session.idCompania]);
        res.json(rows);
      } else {
        res.json([]);
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Rellena los servicios por defecto del colegio profesional correspondiente para una
  // empresa ya existente (Fisioterapia/Nutrición/Ambas). Idempotente: no duplica servicios
  // cuyo nombre ya exista para esa empresa. No hace nada para Spa (perfilCompania sin colegio).
  app.post("/api/companies/:id/servicios-defecto", requireAuth, async (req, res) => {
    try {
      const idCompania = parseInt(req.params.id);
      const session = sessionOf(req);
      if (!isSaasAdmin(session) && !(session.idCompania === idCompania && session.rol === "Administrador")) {
        return res.status(403).json({ error: "No autorizado." });
      }
      let company: Company | undefined;
      let existentes: Servicio[];
      if (dbConnected && pool) {
        const [companyRows] = await pool.query("SELECT * FROM companias WHERE id_compania = ?", [idCompania]);
        company = (companyRows as any[]).map(row => normalizeRow(row, 'id_compania'))[0];
        const [servicioRows] = await pool.query("SELECT * FROM servicios WHERE idCompania = ?", [idCompania]);
        existentes = (servicioRows as any[]).map(row => normalizeRow(row, 'id_servicio'));
      } else {
        company = localCompanies.find(c => c.id === idCompania);
        existentes = localServicios.filter(s => s.idCompania === idCompania);
      }
      if (!company) return res.status(404).json({ error: "Empresa no encontrada." });

      const nombresExistentes = new Set(existentes.map(s => s.nombre));
      // Perfil Legal con BD: el catálogo sugerido sale de servicios_defecto_perfil. Los demás perfiles (y el
      // modo sin BD) usan la lista de siempre.
      let defecto: Array<Omit<Servicio, "id" | "idCompania">>;
      if (dbConnected && pool && company.perfilCompania === "Legal") {
        const [filas] = await pool.query(
          "SELECT nombre, precio, porcentajeIva, duracionMinutos, codigoCabys, unidadMedida, precioVariable FROM servicios_defecto_perfil WHERE perfil = ? AND activo = 1 ORDER BY orden, id",
          [company.perfilCompania]
        );
        defecto = (filas as any[]).map(f => ({
          tipo: "SERVICIO" as const, stock: null, stockMinimo: null, costoUnitario: null, codigoBarras: null,
          nombre: f.nombre, precio: f.precioVariable ? 0 : Number(f.precio), porcentajeIva: f.porcentajeIva != null ? Number(f.porcentajeIva) : null,
          duracionMinutos: f.duracionMinutos, codigoCabys: f.codigoCabys, unidadMedida: f.unidadMedida, activo: true, precioVariable: !!f.precioVariable
        }));
      } else {
        defecto = serviciosDefectoParaPerfil(company.perfilCompania);
      }
      const porAgregar = defecto.filter(s => !nombresExistentes.has(s.nombre));

      const agregados: Servicio[] = [];
      const copiaEspecialidad = await columnaExiste("servicios", "especialidad");
      for (const s of porAgregar) {
        if (dbConnected && pool) {
          const [result] = await pool.query(
            `INSERT INTO servicios (idCompania, nombre, precio, porcentajeIva, duracionMinutos, codigoCabys, unidadMedida, activo, precioVariable${copiaEspecialidad ? ", especialidad" : ""}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?${copiaEspecialidad ? ", ?" : ""})`,
            [idCompania, s.nombre, s.precio, s.porcentajeIva, s.duracionMinutos, s.codigoCabys, s.unidadMedida, s.activo ? 1 : 0, s.precioVariable ? 1 : 0, ...(copiaEspecialidad ? [normalizarEspecialidad(s.especialidad)] : [])]
          );
          agregados.push({ ...s, id: (result as any).insertId, idCompania });
        } else {
          const nuevo = { ...s, id: Math.max(0, ...localServicios.map(item => item.id)) + 1, idCompania };
          localServicios.push(nuevo);
          agregados.push(nuevo);
        }
      }

      res.json({ agregados });
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // 10. Hacienda Digital Signature Config
  // Columnas de numeración por tipo de documento: último usado y numeración mínima (piso para una
  // empresa que viene de otro sistema: el siguiente número es max(último, mínimo) + 1).
  const NUMERACION_POR_TIPO = {
    "01": { ultimo: "ultimo_consecutivo", minimo: "numeracion_minima_fe", local: "ultimoConsecutivo", localMin: "numeracionMinimaFe", nombre: "Facturas" },
    "02": { ultimo: "ultimo_consecutivo_nd", minimo: "numeracion_minima_nd", local: "ultimoConsecutivoNd", localMin: "numeracionMinimaNd", nombre: "Notas de Débito" },
    "03": { ultimo: "ultimo_consecutivo_nc", minimo: "numeracion_minima_nc", local: "ultimoConsecutivoNc", localMin: "numeracionMinimaNc", nombre: "Notas de Crédito" },
    "04": { ultimo: "ultimo_consecutivo_te", minimo: "numeracion_minima_te", local: "ultimoConsecutivoTe", localMin: "numeracionMinimaTe", nombre: "Tiquetes" }
  } as const;
  type TipoNumeracion = keyof typeof NUMERACION_POR_TIPO;
  const esTipoNumeracion = (t: unknown): t is TipoNumeracion => typeof t === "string" && t in NUMERACION_POR_TIPO;
  const INT_MAX_COLUMNA = 2147483647;

  function vistaConfigVacia(idCompania: number) {
    // Sin fila todavía: los valores por omisión reales son los DEFAULT de las columnas (la fila se
    // crea al guardar o al emitir el primer comprobante). Sin configuración se factura en pruebas
    // locales (ver leerAmbienteHacienda), y la pantalla lo muestra así.
    return {
      idCompania, ambiente: 'PRUEBAS_LOCAL', usuarioAtv: '', tienePasswordAtv: false,
      tieneCertificado: false, certificadoNombreArchivo: null, certificadoVenceEn: null,
      ultimoConsecutivo: 0, ultimoConsecutivoNc: 0, ultimoConsecutivoNd: 0, ultimoConsecutivoTe: 0,
      sucursal: null, terminal: null, numeracionMinimaFe: 0, numeracionMinimaNc: 0, numeracionMinimaNd: 0, numeracionMinimaTe: 0,
      correoAutomatico: true, configVerificada: false, configVerificadaEn: null
    };
  }

  /** Lo que ve la pantalla de configuración (nunca la llave, el PIN ni la contraseña). */
  async function vistaConfigHacienda(idCompania: number): Promise<any> {
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT * FROM compania_hacienda_config WHERE id_compania = ?", [idCompania]);
      const row = (rows as any[])[0];
      if (!row) return vistaConfigVacia(idCompania);
      return {
        idCompania: row.id_compania,
        ambiente: row.ambiente,
        usuarioAtv: row.usuario_atv || '',
        tienePasswordAtv: !!row.password_atv_enc,
        tieneCertificado: !!row.certificado_p12_enc,
        certificadoNombreArchivo: row.certificado_nombre_archivo,
        certificadoVenceEn: row.certificado_vence_en ? new Date(row.certificado_vence_en).toISOString().split('T')[0] : null,
        ultimoConsecutivo: row.ultimo_consecutivo || 0,
        ultimoConsecutivoNc: row.ultimo_consecutivo_nc || 0,
        ultimoConsecutivoNd: row.ultimo_consecutivo_nd || 0,
        ultimoConsecutivoTe: row.ultimo_consecutivo_te || 0,
        sucursal: row.sucursal ?? null,
        terminal: row.terminal ?? null,
        numeracionMinimaFe: row.numeracion_minima_fe || 0,
        numeracionMinimaNc: row.numeracion_minima_nc || 0,
        numeracionMinimaNd: row.numeracion_minima_nd || 0,
        numeracionMinimaTe: row.numeracion_minima_te || 0,
        correoAutomatico: row.correo_automatico == null ? true : !!row.correo_automatico,
        configVerificada: !!row.config_verificada,
        configVerificadaEn: row.config_verificada_en ? new Date(row.config_verificada_en).toISOString() : null
      };
    }
    const row = localHaciendaConfigs.find(c => c.idCompania === idCompania);
    if (!row) return vistaConfigVacia(idCompania);
    const { passwordAtvCifrado, certificadoP12Cifrado, certificadoPinCifrado, ...resto } = row;
    return { ...resto, tienePasswordAtv: !!passwordAtvCifrado, tieneCertificado: !!certificadoP12Cifrado };
  }

  app.get("/api/hacienda-config/:idCompania", requireAuth, async (req, res) => {
    try {
      const idCompania = parseInt(req.params.idCompania);
      if (!canAccessCompany(sessionOf(req), idCompania)) {
        return res.status(403).json({ error: "No autorizado." });
      }
      res.json(await vistaConfigHacienda(idCompania));
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  const AMBIENTES_HACIENDA = ["SANDBOX", "PRODUCCION", "PRUEBAS_LOCAL"];
  // Límite técnico de la columna compania_hacienda_config.usuario_atv (varchar(100)).
  const USUARIO_ATV_MAX_LARGO = 100;

  app.post("/api/hacienda-config", requireAuth, async (req, res) => {
    try {
      const b = req.body;
      const idCompania = parseInt(b.idCompania);
      const session = sessionOf(req);
      if (!canAccessCompany(session, idCompania)) {
        return res.status(403).json({ error: "No autorizado." });
      }
      // Credenciales ATV, certificado de firma, ambiente y numeración deciden qué se le declara a
      // Hacienda en nombre de la empresa: solo un Administrador los cambia (antes, cualquier usuario).
      if (session.rol !== "Administrador" && !isSaasAdmin(session)) {
        return res.status(403).json({ error: "Solo un usuario Administrador puede cambiar la configuración de Hacienda." });
      }
      if (!AMBIENTES_HACIENDA.includes(b.ambiente)) {
        return res.status(400).json({ error: "Ambiente de Hacienda inválido." });
      }
      // El usuario ATV se recorta: un espacio al copiar/pegar hace que Hacienda lo rechace (401).
      const usuarioAtv = String(b.usuarioAtv ?? "").trim();
      if (usuarioAtv.length > USUARIO_ATV_MAX_LARGO) {
        return res.status(400).json({ error: `El usuario ATV no puede superar los ${USUARIO_ATV_MAX_LARGO} caracteres.` });
      }

      // Corrección manual de numeración (del POS): fijar el último consecutivo YA emitido ante
      // Hacienda cuando esta empresa facturó antes con otro sistema bajo la misma sucursal/terminal
      // y Hacienda rechaza con "el documento ya fue emitido". Solo puede SUBIR: bajarlo volvería a
      // emitir números que Hacienda ya tiene. Solo un Administrador.
      const correccionConsecutivos: Array<{ columna: string; campo: "ultimoConsecutivo" | "ultimoConsecutivoNc" | "ultimoConsecutivoNd" | "ultimoConsecutivoTe"; valor: number }> = [];
      for (const [campo, columna] of [["ultimoConsecutivo", "ultimo_consecutivo"], ["ultimoConsecutivoNc", "ultimo_consecutivo_nc"], ["ultimoConsecutivoNd", "ultimo_consecutivo_nd"], ["ultimoConsecutivoTe", "ultimo_consecutivo_te"]] as const) {
        if (b[campo] == null || String(b[campo]).trim() === "") continue;
        const valor = Number(b[campo]);
        // Tope de las columnas INT de compania_hacienda_config (con STRICT_TRANS_TABLES, un valor
        // mayor falla el UPDATE después de haber guardado el resto de la configuración).
        if (!Number.isInteger(valor) || valor < 0 || valor > INT_MAX_COLUMNA) {
          return res.status(400).json({ error: "El último consecutivo debe ser un número entero entre 0 y 2147483647." });
        }
        correccionConsecutivos.push({ columna, campo, valor });
      }

      // Numeración mínima por tipo (piso): se puede fijar libremente porque el siguiente número es
      // max(último, mínimo) + 1 — bajarla nunca reutiliza un número ya emitido.
      const minimos: Array<{ columna: string; campo: "numeracionMinimaFe" | "numeracionMinimaNc" | "numeracionMinimaNd" | "numeracionMinimaTe"; valor: number }> = [];
      for (const tipo of Object.keys(NUMERACION_POR_TIPO) as TipoNumeracion[]) {
        const { minimo, localMin } = NUMERACION_POR_TIPO[tipo];
        if (b[localMin] == null || String(b[localMin]).trim() === "") continue;
        const valor = Number(b[localMin]);
        if (!Number.isInteger(valor) || valor < 0 || valor > INT_MAX_COLUMNA) {
          return res.status(400).json({ error: "La numeración mínima debe ser un número entero entre 0 y 2147483647." });
        }
        minimos.push({ columna: minimo, campo: localMin, valor });
      }

      // Sucursal y terminal del consecutivo (opcionales: sin valor se conserva lo guardado).
      const sucursal = b.sucursal != null && String(b.sucursal).trim() !== "" ? String(b.sucursal).trim() : null;
      const terminal = b.terminal != null && String(b.terminal).trim() !== "" ? String(b.terminal).trim() : null;
      if (sucursal != null && !/^\d{3}$/.test(sucursal)) return res.status(400).json({ error: "La sucursal debe tener exactamente 3 dígitos (ej. 001)." });
      if (terminal != null && !/^\d{5}$/.test(terminal)) return res.status(400).json({ error: "La terminal debe tener exactamente 5 dígitos (ej. 00001)." });
      if (sucursal != null && Number(sucursal) === 0) return res.status(400).json({ error: "La sucursal no puede ser 000." });
      if (terminal != null && Number(terminal) === 0) return res.status(400).json({ error: "La terminal no puede ser 00000." });
      const correoAutomatico = typeof b.correoAutomatico === "boolean" ? b.correoAutomatico : null;

      let existing: { passwordAtvCifrado: string; certificadoP12Cifrado: string; certificadoPinCifrado: string; certificadoNombreArchivo: string | null; ambiente: string | null; usuarioAtv: string | null } | undefined;

      if (dbConnected && pool) {
        const [rows] = await pool.query("SELECT ambiente, usuario_atv, password_atv_enc, certificado_p12_enc, certificado_password_enc, certificado_nombre_archivo FROM compania_hacienda_config WHERE id_compania = ?", [idCompania]);
        const row = (rows as any[])[0];
        if (row) {
          existing = {
            passwordAtvCifrado: row.password_atv_enc ? row.password_atv_enc.toString() : '',
            certificadoP12Cifrado: row.certificado_p12_enc ? row.certificado_p12_enc.toString() : '',
            certificadoPinCifrado: row.certificado_password_enc ? row.certificado_password_enc.toString() : '',
            certificadoNombreArchivo: row.certificado_nombre_archivo,
            ambiente: row.ambiente ?? null,
            usuarioAtv: row.usuario_atv ?? null
          };
        }
      } else {
        const row = localHaciendaConfigs.find(c => c.idCompania === idCompania);
        if (row) {
          existing = {
            passwordAtvCifrado: row.passwordAtvCifrado,
            certificadoP12Cifrado: row.certificadoP12Cifrado,
            certificadoPinCifrado: row.certificadoPinCifrado,
            certificadoNombreArchivo: row.certificadoNombreArchivo,
            ambiente: row.ambiente,
            usuarioAtv: row.usuarioAtv
          };
        }
      }

      const cambiaPassword = !!(b.passwordAtv && String(b.passwordAtv).trim());
      const cambiaCertificado = !!(b.certificadoP12Base64 && String(b.certificadoP12Base64).trim());
      const cambiaPin = !!(b.certificadoPin && String(b.certificadoPin).trim());

      const passwordAtvCifrado = cambiaPassword
        ? encryptSecret(String(b.passwordAtv).trim())
        : (existing?.passwordAtvCifrado || '');

      const certificadoP12Cifrado = cambiaCertificado
        ? encryptSecret(String(b.certificadoP12Base64).trim())
        : (existing?.certificadoP12Cifrado || '');

      const certificadoPinCifrado = cambiaPin
        ? encryptSecret(String(b.certificadoPin).trim())
        : (existing?.certificadoPinCifrado || '');

      const certificadoNombreArchivo = b.certificadoNombreArchivo || existing?.certificadoNombreArchivo || null;

      let certificadoVenceEn: string | null = null;
      if (certificadoP12Cifrado && certificadoPinCifrado) {
        try {
          const p12Base64 = decryptSecret(certificadoP12Cifrado);
          const pin = decryptSecret(certificadoPinCifrado);
          const info = verificarLlaveP12(p12Base64, pin);
          certificadoVenceEn = info.validoHasta.split('T')[0];
        } catch (err: any) {
          return res.status(400).json({ error: `${err.message} No se guardó ningún cambio.` });
        }
      }

      // Cambió algo de lo que comprueba «Probar configuración»: la verificación anterior ya no vale.
      const reiniciaVerificacion = !existing || cambiaPassword || cambiaCertificado || cambiaPin
        || existing.ambiente !== b.ambiente || (existing.usuarioAtv || '') !== usuarioAtv;

      if (dbConnected && pool) {
        const [exists] = await pool.query("SELECT id_compania FROM compania_hacienda_config WHERE id_compania = ?", [idCompania]);
        if ((exists as any).length > 0) {
          await pool.query(
            "UPDATE compania_hacienda_config SET ambiente = ?, usuario_atv = ?, password_atv_enc = ?, certificado_p12_enc = ?, certificado_password_enc = ?, certificado_nombre_archivo = ?, certificado_vence_en = ? WHERE id_compania = ?",
            [b.ambiente, usuarioAtv, passwordAtvCifrado, certificadoP12Cifrado, certificadoPinCifrado, certificadoNombreArchivo, certificadoVenceEn, idCompania]
          );
        } else {
          await pool.query(
            "INSERT INTO compania_hacienda_config (id_compania, ambiente, usuario_atv, password_atv_enc, certificado_p12_enc, certificado_password_enc, certificado_nombre_archivo, certificado_vence_en) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            [idCompania, b.ambiente, usuarioAtv, passwordAtvCifrado, certificadoP12Cifrado, certificadoPinCifrado, certificadoNombreArchivo, certificadoVenceEn]
          );
        }
        if (sucursal != null) await pool.query("UPDATE compania_hacienda_config SET sucursal = ? WHERE id_compania = ?", [sucursal, idCompania]);
        if (terminal != null) await pool.query("UPDATE compania_hacienda_config SET terminal = ? WHERE id_compania = ?", [terminal, idCompania]);
        if (correoAutomatico != null) await pool.query("UPDATE compania_hacienda_config SET correo_automatico = ? WHERE id_compania = ?", [correoAutomatico ? 1 : 0, idCompania]);
        for (const m of minimos) await pool.query(`UPDATE compania_hacienda_config SET ${m.columna} = ? WHERE id_compania = ?`, [m.valor, idCompania]);
        if (reiniciaVerificacion) await pool.query("UPDATE compania_hacienda_config SET config_verificada = 0, config_verificada_en = NULL WHERE id_compania = ?", [idCompania]);
        for (const c of correccionConsecutivos) {
          await pool.query(`UPDATE compania_hacienda_config SET ${c.columna} = GREATEST(${c.columna}, ?) WHERE id_compania = ?`, [c.valor, idCompania]);
        }
      } else {
        const cfg = configLocalHacienda(idCompania);
        Object.assign(cfg, {
          ambiente: b.ambiente, usuarioAtv,
          passwordAtvCifrado, certificadoP12Cifrado, certificadoPinCifrado,
          certificadoNombreArchivo, certificadoVenceEn
        });
        if (sucursal != null) cfg.sucursal = sucursal;
        if (terminal != null) cfg.terminal = terminal;
        if (correoAutomatico != null) cfg.correoAutomatico = correoAutomatico;
        for (const m of minimos) cfg[m.campo] = m.valor;
        if (reiniciaVerificacion) { cfg.configVerificada = false; cfg.configVerificadaEn = null; }
        for (const c of correccionConsecutivos) cfg[c.campo] = Math.max(cfg[c.campo], c.valor);
      }
      // Credenciales o ambiente nuevos: el token del IdP en caché ya no corresponde.
      cacheTokens.invalidarEmpresa(idCompania);

      res.json(await vistaConfigHacienda(idCompania));
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Sube la numeración desde una clave (50 dígitos) o un consecutivo (20) pegado de otro sistema:
  // el contador de ese tipo de documento queda en GREATEST(actual, pegado), así el siguiente
  // comprobante nunca repite un número que Hacienda ya tiene. Solo sube. Solo Administrador.
  app.post("/api/hacienda-config/ajustar-numeracion", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      if (session.rol !== "Administrador" && !isSaasAdmin(session)) {
        return res.status(403).json({ error: "Solo un usuario Administrador puede ajustar la numeración." });
      }
      const idCompania = session.idCompania;
      const desglose = desglosarClaveOConsecutivo(String(req.body?.texto ?? ""));
      if (!desglose) {
        return res.status(400).json({ error: "Pegue una clave de 50 dígitos o un consecutivo de 20 dígitos." });
      }
      if (!esTipoNumeracion(desglose.tipoDocumento)) {
        return res.status(400).json({ error: `El tipo de documento ${desglose.tipoDocumento} no se emite desde este sistema (solo 01, 02, 03 y 04).` });
      }
      if (desglose.secuencial > INT_MAX_COLUMNA) {
        return res.status(400).json({ error: "El número consecutivo pegado es demasiado grande." });
      }
      const company = await fetchCompanyById(idCompania);
      if (desglose.cedulaEmisor12 && company && limpiarIdentificacion(company.identificacion).padStart(12, "0").slice(-12) !== desglose.cedulaEmisor12) {
        return res.status(400).json({ error: "La clave pegada es de otro emisor (la cédula no coincide con la de esta empresa)." });
      }
      const vista = await vistaConfigHacienda(idCompania);
      const sucursalActual = vista.sucursal, terminalActual = vista.terminal;
      if (sucursalActual && terminalActual && (sucursalActual !== desglose.sucursal || terminalActual !== desglose.terminal)) {
        return res.status(400).json({ error: `Ese consecutivo es de la sucursal ${desglose.sucursal}, terminal ${desglose.terminal}, y esta empresa emite con la sucursal ${sucursalActual}, terminal ${terminalActual}. Con otra sucursal o terminal la numeración no choca; si esta empresa debe usar esa, cámbiela primero.` });
      }
      const n = NUMERACION_POR_TIPO[desglose.tipoDocumento];
      if (dbConnected && pool) {
        await pool.query("INSERT IGNORE INTO compania_hacienda_config (id_compania, ambiente) VALUES (?, 'PRUEBAS_LOCAL')", [idCompania]);
        await pool.query(`UPDATE compania_hacienda_config SET ${n.ultimo} = GREATEST(${n.ultimo}, ?) WHERE id_compania = ?`, [desglose.secuencial, idCompania]);
      } else {
        const cfg = configLocalHacienda(idCompania);
        cfg[n.local] = Math.max(cfg[n.local], desglose.secuencial);
      }
      console.log(`[Hacienda] Numeración de ${n.nombre} ajustada con un número pegado (empresa ${idCompania}, usuario ${session.userId}): mínimo ${desglose.secuencial}.`);
      res.json({ tipoDocumento: desglose.tipoDocumento, nombre: n.nombre, secuencialPegado: desglose.secuencial, config: await vistaConfigHacienda(idCompania) });
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  async function cargarCertificadoEmpresa(idCompania: number): Promise<{ p12Base64: string; pin: string } | null> {
    let certificadoP12Cifrado: string | undefined;
    let certificadoPinCifrado: string | undefined;

    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT certificado_p12_enc, certificado_password_enc FROM compania_hacienda_config WHERE id_compania = ?", [idCompania]);
      const row = (rows as any[])[0];
      certificadoP12Cifrado = row?.certificado_p12_enc ? row.certificado_p12_enc.toString() : undefined;
      certificadoPinCifrado = row?.certificado_password_enc ? row.certificado_password_enc.toString() : undefined;
    } else {
      const row = localHaciendaConfigs.find(c => c.idCompania === idCompania);
      certificadoP12Cifrado = row?.certificadoP12Cifrado || undefined;
      certificadoPinCifrado = row?.certificadoPinCifrado || undefined;
    }

    if (!certificadoP12Cifrado || !certificadoPinCifrado) return null;

    return {
      p12Base64: decryptSecret(certificadoP12Cifrado),
      pin: decryptSecret(certificadoPinCifrado)
    };
  }

  app.post("/api/hacienda/verificar-certificado", requireAuth, async (req, res) => {
    try {
      const idCompania = parseInt(req.body.idCompania);
      if (!canAccessCompany(sessionOf(req), idCompania)) {
        return res.status(403).json({ error: "No autorizado." });
      }
      const cert = await cargarCertificadoEmpresa(idCompania);
      if (!cert) {
        return res.status(400).json({ error: "No se ha configurado un certificado criptográfico (.p12) para esta empresa." });
      }
      const info = verificarLlaveP12(cert.p12Base64, cert.pin);
      res.json(info);
    } catch (err: any) {
      res.status(400).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Firma un XML arbitrario con el certificado legal de la empresa. Ninguna pantalla lo usa; queda
  // solo para Administrador mientras se decide si se elimina.
  app.post("/api/hacienda/firmar", requireAuth, async (req, res) => {
    try {
      const idCompania = parseInt(req.body.idCompania);
      const session = sessionOf(req);
      if (!canAccessCompany(session, idCompania)) {
        return res.status(403).json({ error: "No autorizado." });
      }
      if (session.rol !== "Administrador" && !isSaasAdmin(session)) {
        return res.status(403).json({ error: "Solo un usuario Administrador puede firmar con el certificado de la empresa." });
      }
      if (esCompaniaPlataforma(idCompania)) {
        return res.status(403).json({ error: MENSAJE_PLATAFORMA_SIN_COMPROBANTES });
      }
      const xml = req.body.xml;
      if (!xml || typeof xml !== 'string') {
        return res.status(400).json({ error: "Falta el XML a firmar." });
      }
      const cert = await cargarCertificadoEmpresa(idCompania);
      if (!cert) {
        return res.status(400).json({ error: "No se ha configurado un certificado criptográfico (.p12) para esta empresa." });
      }
      const xmlFirmado = await firmarXadesEpes(xml, cert.p12Base64, cert.pin, (await parametrosFacturacion()).politicaFirma);
      res.json({ xmlFirmado });
    } catch (err: any) {
      res.status(400).json({ error: mensajeErrorPublico(err) });
    }
  });

  async function cargarCredencialesAtv(idCompania: number): Promise<CredencialesAtv | null> {
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT ambiente, usuario_atv, password_atv_enc FROM compania_hacienda_config WHERE id_compania = ?", [idCompania]);
      const row = (rows as any[])[0];
      if (!row || !row.usuario_atv || !row.password_atv_enc) return null;
      return { ambiente: row.ambiente, usuarioAtv: row.usuario_atv, passwordAtv: decryptSecret(row.password_atv_enc.toString()) };
    } else {
      const row = localHaciendaConfigs.find(c => c.idCompania === idCompania);
      if (!row || !row.usuarioAtv || !row.passwordAtvCifrado) return null;
      return { ambiente: row.ambiente, usuarioAtv: row.usuarioAtv, passwordAtv: decryptSecret(row.passwordAtvCifrado) };
    }
  }

  /**
   * Ambiente de Hacienda de la empresa leído solo de la configuración (no de las credenciales ATV): una
   * empresa en PRUEBAS_LOCAL puede no tener usuario/clave ATV y aun así emitir comprobantes de prueba.
   * Sin fila de configuración es PRUEBAS_LOCAL, igual que configLocalHacienda.
   */
  async function leerAmbienteHacienda(idCompania: number): Promise<"SANDBOX" | "PRODUCCION" | "PRUEBAS_LOCAL"> {
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT ambiente FROM compania_hacienda_config WHERE id_compania = ?", [idCompania]);
      return (rows as any[])[0]?.ambiente ?? "PRUEBAS_LOCAL";
    }
    return localHaciendaConfigs.find(c => c.idCompania === idCompania)?.ambiente ?? "PRUEBAS_LOCAL";
  }

  // Modo sin BD: la configuración de Hacienda solo existía si alguien la guardó, y los contadores
  // de consecutivo viven en ella — sin esto, facturar sin haberla guardado reventaba con un
  // "cannot read properties of undefined". Sucursal/terminal: los mismos DEFAULT de las columnas.
  function configLocalHacienda(idCompania: number): LocalHaciendaConfig {
    let cfg = localHaciendaConfigs.find(c => c.idCompania === idCompania);
    if (!cfg) {
      cfg = {
        idCompania, ambiente: "PRUEBAS_LOCAL", usuarioAtv: "", passwordAtvCifrado: "", certificadoP12Cifrado: "", certificadoPinCifrado: "",
        certificadoNombreArchivo: null, certificadoVenceEn: null, ultimoConsecutivo: 0, ultimoConsecutivoNc: 0, ultimoConsecutivoNd: 0,
        ultimoConsecutivoTe: 0, sucursal: "001", terminal: "00001", numeracionMinimaFe: 0, numeracionMinimaNc: 0, numeracionMinimaNd: 0,
        numeracionMinimaTe: 0, correoAutomatico: true, configVerificada: false, configVerificadaEn: null
      };
      localHaciendaConfigs.push(cfg);
    }
    return cfg;
  }

  // Prefijo de mensajeError de un comprobante en ERROR cuyo envío se cortó sin poder confirmar si
  // Hacienda lo recibió. La cola lo sigue CONSULTANDO (nunca lo reenvía) y, mientras una Nota esté
  // así o en cola, no se emiten más Notas ni se anula la factura que referencia: si Hacienda sí la
  // tiene, emitir otra la duplicaría (ver notaEnEnvioIncierto).
  const MARCA_ENVIO_INCIERTO = "Envío incierto:";

  // Una sola operación a la vez sobre la misma factura (anular, Nota de Crédito, Nota de Débito) o
  // la misma consulta (facturarla). Entre revisar el estado y guardar el resultado pasan varios
  // segundos de transmisión y sondeo a Hacienda; dos solicitudes simultáneas —un doble clic, dos
  // pestañas— pasaban las dos la revisión y transmitían dos Notas de Crédito, que ante Hacienda ya
  // no se pueden retirar. Un candado en memoria basta: el servidor corre como un solo proceso pm2
  // (y la cola en segundo plano reclama cada fila con un UPDATE condicional, ver procesarColaHacienda).
  const operacionesEnCurso = new Set<string>();
  const candadoPorFactura = (req: any) => `factura:${parseInt(req.params.id)}`;
  const candadoPorConsulta = (req: any) => req.body?.idConsulta != null ? `consulta:${parseInt(req.body.idConsulta)}` : null;
  function unaOperacionALaVez(clave: (req: any) => string | null, handler: (req: any, res: any) => Promise<any>) {
    return async (req: any, res: any) => {
      const candado = clave(req);
      if (candado && operacionesEnCurso.has(candado)) {
        return res.status(409).json({ error: "Ya hay otra operación en curso sobre esta factura. Espere a que termine y revise el resultado antes de reintentar." });
      }
      if (candado) operacionesEnCurso.add(candado);
      try {
        await handler(req, res);
      } finally {
        if (candado) operacionesEnCurso.delete(candado);
      }
    };
  }

  // ======================= Emisión: guardar primero, transmitir después =======================
  // Cada comprobante se numera, se firma UNA vez y se guarda (estado PENDIENTE, con su clave y su
  // XML firmado) en la misma transacción; después se intenta transmitir una vez en la misma
  // solicitud (casi siempre el usuario ve el estado final de inmediato) y, si no se pudo, lo sigue
  // la cola en segundo plano. Así un comprobante que Hacienda aceptó nunca se pierde por un INSERT
  // local fallido (antes se transmitía primero y se guardaba después).

  interface ParametrosFacturacion {
    sondeo: ParametrosSondeo;
    fetchTimeoutMs: number;
    politicaFirma: PoliticaFirma;
    cola: ParametrosCola & { intervaloSeg: number; lote: number; bloqueoSeg: number };
    tokenMargenSeg: number;
    unidadServicio: string;
    unidadMercancia: string;
    /** Códigos del catálogo UNIDAD_MEDIDA que son de servicio (hacienda_unidades_servicio). */
    unidadesServicio: string[];
    codigoDescuentoDefecto: string;
    toleranciaMedioPago: number;
    mediosPagoMax: number;
    detalleMin: number;
    detalleMax: number;
    condicionesExigenReceptor: string[];
    /** Tipos de identificación del receptor que exigen código de actividad económica (cédula jurídica). */
    tiposIdExigenActividadReceptor: string[];
    /** Reintentos de una transacción de emisión ante un interbloqueo de MySQL (ER_LOCK_DEADLOCK). */
    transaccionReintentos: number;
    /** Segundos tras los cuales un envío automático de correo "en curso" se considera caído. */
    correoBloqueoSeg: number;
  }

  // Modo SIN base de datos (demostración en memoria): no existe parametros_sistema y nada se
  // transmite a Hacienda (los endpoints también salen de la BD). Con BD todos estos valores son
  // OBLIGATORIOS en parametros_sistema (docs/sql/2026-11-27-facturacion-robusta.sql los siembra).
  // La política de firma queda vacía a propósito: sin BD no se firma.
  const PARAMETROS_FACTURACION_SIN_BD: ParametrosFacturacion = {
    sondeo: { intentos: 4, esperaMs: 2000, plazoMs: 12000, consultaTimeoutMs: 5000 },
    fetchTimeoutMs: 20000,
    politicaFirma: { url: "", hashSha256: "" },
    cola: { intervaloSeg: 60, lote: 20, bloqueoSeg: 300, backoffBaseSeg: 60, backoffMaxSeg: 3600, maxIntentos: 12 },
    tokenMargenSeg: 60,
    unidadServicio: "Sp",
    unidadMercancia: "Unid",
    unidadesServicio: UNIDADES_SERVICIO_SIN_BD,
    codigoDescuentoDefecto: "07",
    toleranciaMedioPago: 0.01,
    mediosPagoMax: 4,
    detalleMin: 3,
    detalleMax: 200,
    condicionesExigenReceptor: ["02"],
    tiposIdExigenActividadReceptor: ["02"],
    transaccionReintentos: 3,
    correoBloqueoSeg: 600
  };
  let margenTokenSeg = PARAMETROS_FACTURACION_SIN_BD.tokenMargenSeg;
  let avisoBloqueoCorto = false;

  /** Número (puede ser decimal y 0) obligatorio de parametros_sistema. */
  async function parametroDecimal(clave: string): Promise<number> {
    const n = Number(((await parametro(clave)) ?? "").trim());
    if (((await parametro(clave)) ?? "").trim() === "" || !Number.isFinite(n) || n < 0) throw new ParametroFaltanteError(`Falta configurar el parámetro del sistema «${clave}».`);
    return n;
  }

  async function parametrosFacturacion(): Promise<ParametrosFacturacion> {
    if (!dbConnected || !pool) return PARAMETROS_FACTURACION_SIN_BD;
    const [intentos, esperaMs, plazoMs, consultaTimeoutMs, fetchTimeoutMs, url, hash, intervaloSeg, lote, bloqueoConfigurado, backoffBaseSeg, backoffMaxSeg, maxIntentos,
      tokenMargenSeg, unidadServicio, unidadMercancia, codigoDescuentoDefecto, toleranciaMedioPago, mediosPagoMax, detalleMin, detalleMax, condiciones,
      transaccionReintentos, correoBloqueoSeg, tiposActividad, unidadesServicioTexto] = await Promise.all([
      parametroEntero("hacienda_sondeo_intentos"), parametroEntero("hacienda_sondeo_espera_ms"), parametroEntero("hacienda_sondeo_plazo_ms"),
      parametroEntero("hacienda_consulta_timeout_ms"), parametroEntero("hacienda_fetch_timeout_ms"),
      parametroRequerido("hacienda_politica_firma_url"), parametroRequerido("hacienda_politica_firma_hash"),
      parametroEntero("hacienda_cola_intervalo_seg"), parametroEntero("hacienda_cola_lote"), parametroEntero("hacienda_cola_bloqueo_seg"),
      parametroEntero("hacienda_cola_backoff_base_seg"), parametroEntero("hacienda_cola_backoff_max_seg"), parametroEntero("hacienda_cola_max_intentos"),
      parametroEntero("hacienda_token_margen_seg"), parametroRequerido("hacienda_unidad_medida_servicio"), parametroRequerido("hacienda_unidad_medida_mercancia"),
      parametroRequerido("hacienda_codigo_descuento_defecto"), parametroDecimal("hacienda_medio_pago_tolerancia"), parametroEntero("hacienda_medios_pago_max"),
      parametroEntero("hacienda_detalle_min"), parametroEntero("hacienda_detalle_max"), parametroRequerido("hacienda_condiciones_exigen_receptor"),
      parametroEntero("hacienda_transaccion_reintentos"), parametroEntero("hacienda_correo_bloqueo_seg"),
      parametroRequerido("hacienda_tipos_id_exigen_actividad_receptor"), parametroRequerido("hacienda_unidades_servicio")
    ]);
    margenTokenSeg = tokenMargenSeg;
    // El reclamo de un comprobante debe durar más que un ciclo completo (token + envío + sondeo +
    // consulta): si no, otro proceso podría tomarlo a mitad del envío. Se usa el mayor y se avisa.
    const bloqueo = bloqueoMinimoSeg(bloqueoConfigurado, fetchTimeoutMs, plazoMs);
    if (bloqueo.ajustado && !avisoBloqueoCorto) {
      console.warn(`[Hacienda] hacienda_cola_bloqueo_seg (${bloqueoConfigurado}) es menor que un ciclo de envío; se usa ${bloqueo.seg}.`);
      avisoBloqueoCorto = true;
    }
    const bloqueoSeg = bloqueo.seg;
    return {
      sondeo: { intentos, esperaMs, plazoMs, consultaTimeoutMs },
      fetchTimeoutMs,
      politicaFirma: { url, hashSha256: hash },
      cola: { intervaloSeg, lote, bloqueoSeg, backoffBaseSeg, backoffMaxSeg, maxIntentos },
      tokenMargenSeg, unidadServicio, unidadMercancia, unidadesServicio: leerUnidadesServicio(unidadesServicioTexto),
      codigoDescuentoDefecto, toleranciaMedioPago, mediosPagoMax, detalleMin, detalleMax,
      condicionesExigenReceptor: condiciones.split(",").map(c => c.trim()).filter(Boolean),
      tiposIdExigenActividadReceptor: tiposActividad.split(",").map(c => c.trim()).filter(Boolean),
      transaccionReintentos, correoBloqueoSeg
    };
  }

  /**
   * Transacción de emisión con reintento acotado ante un interbloqueo de MySQL (1213): la función
   * se vuelve a ejecutar completa (reserva de consecutivo, firma, INSERT), porque el rollback deshizo
   * todo y todavía nada salió hacia Hacienda.
   */
  async function enTransaccion<T>(fn: (connection: any) => Promise<T>): Promise<T> {
    const intentosMax = (await parametrosFacturacion()).transaccionReintentos;
    for (let intento = 1; ; intento++) {
      const connection = await pool!.getConnection();
      try {
        await connection.beginTransaction();
        const resultado = await fn(connection);
        await connection.commit();
        return resultado;
      } catch (err: any) {
        await connection.rollback().catch(() => {});
        const interbloqueo = err?.errno === 1213 || err?.code === "ER_LOCK_DEADLOCK";
        if (!interbloqueo || intento >= intentosMax) throw err;
        console.warn(`[Hacienda] Interbloqueo en la transacción de emisión; reintento ${intento + 1} de ${intentosMax}.`);
      } finally {
        connection.release();
      }
    }
  }

  /** Lease (reclamo) en segundos enteros: calza igual en DATETIME y DATETIME(3). */
  const nuevaLease = (bloqueoSeg: number) => new Date(Math.ceil((Date.now() + bloqueoSeg * 1000) / 1000) * 1000);

  /**
   * Reclama un comprobante para trabajarlo (cola, «Consultar estado», anular): UPDATE condicional
   * que solo gana si nadie lo tiene reclamado y (si se indica) sigue en el estado leído. Devuelve la
   * lease o null si otro proceso lo tiene.
   */
  async function reclamarDocumento(id: number, estadoLeido?: string): Promise<Date | null> {
    const p = await parametrosFacturacion();
    const lease = nuevaLease(p.cola.bloqueoSeg);
    const ahora = new Date();
    if (dbConnected && pool) {
      const [r] = await pool.query(
        `UPDATE facturas SET hacienda_procesando_hasta = ? WHERE id_factura = ? AND (hacienda_procesando_hasta IS NULL OR hacienda_procesando_hasta < ?)${estadoLeido ? " AND estado = ?" : ""}`,
        estadoLeido ? [lease, id, ahora, estadoLeido] : [lease, id, ahora]
      );
      return (r as any).affectedRows === 1 ? lease : null;
    }
    const local: any = localFacturas.find(f => f.id === id);
    if (!local) return null;
    const actual = local.haciendaProcesandoHasta ? new Date(local.haciendaProcesandoHasta) : null;
    if (actual && actual.getTime() >= ahora.getTime()) return null;
    if (estadoLeido && local.estado !== estadoLeido) return null;
    local.haciendaProcesandoHasta = lease;
    return lease;
  }

  // Catálogos de Hacienda (condición de venta, medios de pago, códigos de descuento) en la tabla
  // hacienda_catalogos; caché de 60 s como parametros_sistema.
  let cacheCatalogos: { filas: EntradaCatalogo[]; expira: number } | null = null;
  async function catalogosHacienda(): Promise<EntradaCatalogo[]> {
    if (!dbConnected || !pool) return CATALOGOS_SIN_BD;
    if (cacheCatalogos && cacheCatalogos.expira > Date.now()) return cacheCatalogos.filas;
    let filas: EntradaCatalogo[];
    try {
      const [rows] = await pool.query("SELECT tipo, codigo, descripcion, orden FROM hacienda_catalogos WHERE activo = 1 ORDER BY tipo, orden, codigo");
      filas = (rows as any[]).map(r => ({ tipo: String(r.tipo) as TipoCatalogo, codigo: String(r.codigo), descripcion: String(r.descripcion), orden: Number(r.orden) || 0 }));
    } catch (err: any) {
      if (cacheCatalogos) return cacheCatalogos.filas;
      throw new ParametroFaltanteError(`No se pudieron leer los catálogos de Hacienda (hacienda_catalogos): aplique docs/sql/2026-11-27-facturacion-robusta.sql. (${err?.code || err?.message})`);
    }
    if (filas.length === 0) throw new ParametroFaltanteError("El catálogo hacienda_catalogos está vacío: aplique docs/sql/2026-11-27-facturacion-robusta.sql.");
    cacheCatalogos = { filas, expira: Date.now() + 60_000 };
    return filas;
  }

  /** ¿La línea/servicio es una mercancía? Por CABYS (0-4); sin CABYS, por el tipo del servicio. */
  const esMercanciaDeServicio = (codigoCabys: string | null | undefined, tipo: string | null | undefined): boolean =>
    codigoCabys ? esMercanciaPorCabys(codigoCabys) : tipo === "ARTICULO";

  /** Unidad por omisión (parametros_sistema) según sea mercancía o servicio. */
  const unidadPorOmision = (esMercancia: boolean, p: ParametrosFacturacion): string => esMercancia ? p.unidadMercancia : p.unidadServicio;

  /** Mensaje de error de la unidad de medida de un servicio/línea, o null si es válida. */
  function errorUnidadDeServicio(unidad: string | null | undefined, codigoCabys: string | null | undefined, tipo: string | null | undefined, nombre: string, p: ParametrosFacturacion, catalogo: EntradaCatalogo[]): string | null {
    return errorUnidadMedida({
      unidad, esMercancia: esMercanciaDeServicio(codigoCabys, tipo), catalogo, unidadesServicio: p.unidadesServicio, unidadGenerica: p.unidadMercancia, nombre
    });
  }

  // Verificación de CABYS contra el catálogo público de Hacienda, con caché en memoria
  // (TTL = hacienda_cabys_cache_horas). Sin BD no hay URL de Hacienda: SIN_RESPUESTA.
  const cacheCabys = crearCacheCabys();
  async function verificarCabys(codigo: string): Promise<ResultadoCabys> {
    if (!dbConnected || !pool) return { estado: "SIN_RESPUESTA" };
    const [base, horas] = await Promise.all([parametroRequerido("hacienda_api_publica_url"), parametroEntero("hacienda_cabys_cache_horas")]);
    return verificarCabysConCache(cacheCabys, codigo, async c => (await buscarCabysHacienda(base, c, 5)).items, horas * 3_600_000);
  }

  /**
   * Revisa los CABYS distintos de unas líneas. Devuelve el mensaje de error (400) si alguno NO
   * existe en el catálogo de Hacienda, o null si todos existen o Hacienda no respondió (en ese caso
   * se continúa: Hacienda tiene la última palabra al recibir el comprobante).
   */
  async function errorCabysInexistente(lineas: Array<{ codigoCabys: string; nombre: string }>, corregirEn: string): Promise<string | null> {
    const distintos = Array.from(new Set(lineas.map(l => l.codigoCabys)));
    const resultados = await Promise.all(distintos.map(async c => [c, await verificarCabys(c)] as const));
    const inexistente = resultados.find(([, r]) => r.estado === "NO_EXISTE");
    if (!inexistente) return null;
    const codigo = inexistente[0];
    const nombres = Array.from(new Set(lineas.filter(l => l.codigoCabys === codigo).map(l => `«${l.nombre}»`))).join(", ");
    return `El código CABYS ${codigo} de ${nombres} no existe en el catálogo de Hacienda. ${corregirEn}`;
  }

  // Token del IdP en caché por (empresa, ambiente, usuario ATV) hasta expires_in − margen.
  const cacheTokens = crearCacheTokensHacienda({ margenSeg: () => margenTokenSeg });

  async function tokenHacienda(idCompania: number, credenciales: CredencialesAtv, endpoints: EndpointsHacienda, timeoutMs: number): Promise<string> {
    const clave = claveCacheToken(idCompania, credenciales.ambiente, credenciales.usuarioAtv);
    const enCache = cacheTokens.obtener(clave);
    if (enCache) return enCache;
    const nuevo = await obtenerTokenHaciendaConVigencia(endpoints, credenciales.usuarioAtv, credenciales.passwordAtv, timeoutMs);
    cacheTokens.guardar(clave, nuevo);
    return nuevo.token;
  }

  function invalidarTokenHacienda(idCompania: number, credenciales: CredencialesAtv) {
    cacheTokens.invalidar(claveCacheToken(idCompania, credenciales.ambiente, credenciales.usuarioAtv));
  }

  /** Token para una consulta puntual (rutas de consulta); un 401 posterior lo invalida. */
  async function tokenParaConsulta(idCompania: number, credenciales: CredencialesAtv, endpoints: EndpointsHacienda): Promise<string> {
    const p = await parametrosFacturacion();
    return tokenHacienda(idCompania, credenciales, endpoints, p.fetchTimeoutMs);
  }

  // --- Receptor: copia (snapshot) guardada en cada comprobante ---
  interface ReceptorSnapshot {
    tipoIdentificacion: string | null;
    identificacion: string | null;
    nombre: string;
    correo: string | null;
    codigoActividad: string | null;
    esTercero: boolean;
  }

  /** Lee una columna de una fila de BD (snake_case) o del objeto en memoria (camelCase). */
  const leerCampo = (doc: any, snake: string, camel: string): any => (doc && doc[snake] !== undefined ? doc[snake] : doc?.[camel]);

  function receptorDesdePaciente(p: any): ReceptorSnapshot {
    return {
      tipoIdentificacion: p?.tipoIdentificacion ?? null,
      identificacion: p?.identificacion ? String(p.identificacion) : null,
      nombre: String(p?.nombreCompleto ?? ""),
      correo: p?.correoElectronico || null,
      codigoActividad: normalizarCodigoActividadReceptor(p?.codigoActividad),
      esTercero: false
    };
  }

  /** Receptor guardado en el comprobante; null en comprobantes anteriores a la copia (usar el paciente). */
  function receptorGuardado(doc: any): ReceptorSnapshot | null {
    if (doc?.receptorSnapshot) return doc.receptorSnapshot;
    if (doc && doc.receptor_nombre != null) {
      return {
        tipoIdentificacion: doc.receptor_tipo_id ?? null,
        identificacion: doc.receptor_numero ?? null,
        nombre: String(doc.receptor_nombre),
        correo: doc.receptor_correo ?? null,
        codigoActividad: doc.receptor_actividad ?? null,
        esTercero: !!Number(doc.receptor_es_tercero ?? 0)
      };
    }
    return null;
  }

  /** Bloque <Receptor> del XML: solo con identificación costarricense válida (nunca EXT → 03). */
  function receptorParaXml(r: ReceptorSnapshot | null): ReceptorFactura | null {
    if (!r || !identificacionReceptorValida(r.tipoIdentificacion, r.identificacion)) return null;
    return {
      nombre: r.nombre,
      tipoIdentificacion: String(r.tipoIdentificacion),
      identificacion: limpiarIdentificacion(String(r.identificacion)),
      correoElectronico: r.correo || undefined,
      codigoActividad: normalizarCodigoActividad(r.codigoActividad) ?? undefined
    };
  }

  function emisorDe(company: Company): EmisorFactura {
    return {
      nombre: company.razonSocial, nombreComercial: company.nombreComercial,
      tipoIdentificacion: company.tipoIdentificacion, identificacion: company.identificacion,
      correoElectronico: company.correoEmisor, provincia: company.provincia, canton: company.canton,
      distrito: company.distrito, otrasSenas: company.otrasSenas,
      // Nunca se inventa un código: las validaciones previas (problemasEmisor) lo exigen antes de
      // numerar un comprobante real. Solo uno que NO se transmite (SIMULADA) puede llegar sin código.
      codigoActividad: codigoActividadValido(company.actividadEconomica) ?? ""
    };
  }

  /**
   * Reserva el siguiente consecutivo del tipo de documento DENTRO de la transacción de emisión
   * (FOR UPDATE sobre la fila de configuración; upsert si la empresa nunca guardó su configuración).
   * Usa la sucursal/terminal y la numeración mínima de la empresa. Si la transacción se revierte, el
   * número no se pierde.
   */
  async function reservarConsecutivo(connection: any | null, idCompania: number, tipoDocumento: TipoNumeracion): Promise<string> {
    const n = NUMERACION_POR_TIPO[tipoDocumento];
    if (connection) {
      // Primero el SELECT ... FOR UPDATE; la fila solo se crea si falta (antes: INSERT IGNORE y luego
      // FOR UPDATE, que con dos emisiones simultáneas podía interbloquearse). Un interbloqueo que
      // igual ocurra se reintenta completo (enTransaccion).
      const consulta = `SELECT ${n.ultimo} AS ultimo, ${n.minimo} AS minimo, sucursal, terminal FROM compania_hacienda_config WHERE id_compania = ? FOR UPDATE`;
      let [rows] = await connection.query(consulta, [idCompania]);
      if ((rows as any[]).length === 0) {
        await connection.query("INSERT INTO compania_hacienda_config (id_compania, ambiente) VALUES (?, 'PRUEBAS_LOCAL') ON DUPLICATE KEY UPDATE id_compania = id_compania", [idCompania]);
        [rows] = await connection.query(consulta, [idCompania]);
      }
      const row = (rows as any[])[0];
      const siguiente = Math.max(Number(row?.ultimo) || 0, Number(row?.minimo) || 0) + 1;
      await connection.query(`UPDATE compania_hacienda_config SET ${n.ultimo} = ? WHERE id_compania = ?`, [siguiente, idCompania]);
      return generarConsecutivo(siguiente, String(row?.sucursal ?? ""), String(row?.terminal ?? ""), tipoDocumento);
    }
    const cfg = configLocalHacienda(idCompania);
    const siguiente = Math.max(cfg[n.local], cfg[n.localMin]) + 1;
    cfg[n.local] = siguiente;
    return generarConsecutivo(siguiente, cfg.sucursal, cfg.terminal, tipoDocumento);
  }

  /** Datos de configuración que validan una emisión (sin secretos). */
  async function estadoConfigEmision(idCompania: number): Promise<{ certificadoVenceEn: string | null; correoAutomatico: boolean }> {
    const vista = await vistaConfigHacienda(idCompania);
    return { certificadoVenceEn: vista.certificadoVenceEn ?? null, correoAutomatico: vista.correoAutomatico !== false };
  }

  /**
   * Valida un caso legal opcional ligado a una factura o cita: debe existir en la empresa de la sesión
   * y ser del mismo cliente (400). Con `mensajeSiCerrado`, además rechaza (409) un caso CERRADO con ese
   * mensaje. Devuelve el error o null si no hay caso o es válido.
   */
  async function errorCasoDeCliente(idCaso: number | null, idCompania: number, idPaciente: number, mensajeSiCerrado?: string): Promise<{ status: number; error: string } | null> {
    if (idCaso == null) return null;
    if (!Number.isInteger(idCaso)) return { status: 400, error: "El caso indicado no es válido." };
    let caso: { idPaciente: number; estado: string } | undefined;
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT idPaciente, estado FROM casos_legales WHERE id = ? AND idCompania = ?", [idCaso, idCompania]);
      caso = (rows as any[])[0];
    } else {
      caso = localCasos.find(c => c.id === idCaso && c.idCompania === idCompania);
    }
    if (!caso) return { status: 400, error: "El caso indicado no existe en la empresa." };
    if (Number(caso.idPaciente) !== idPaciente) return { status: 400, error: "El caso indicado pertenece a otro cliente." };
    if (mensajeSiCerrado && caso.estado === "CERRADO") return { status: 409, error: mensajeSiCerrado };
    return null;
  }

  interface DocumentoNuevo {
    idCompania: number;
    idCita: number | null;
    idConsulta: number | null;
    idPaciente: number;
    tipoDocumento: string;
    clave: string;
    consecutivo: string;
    fechaEmision: string;
    ambiente: string;
    lineas: any[];
    resumen: ResumenCalculado;
    estado: string;
    mensajeError: string | null;
    condicionVenta: string;
    plazoCredito: number | null;
    mediosPago: MedioPagoComprobante[];
    montoRecibido: number | null;
    idFacturaReferencia: number | null;
    /** Caso legal al que pertenece el comprobante (perfil Legal); las notas heredan el de su factura. */
    idCaso?: number | null;
    motivoAnulacion: string | null;
    xmlFirmado: string | null;
    receptor: ReceptorSnapshot;
    correoCopiaPaciente: boolean;
    notaEfecto: "ANULACION" | "CREDITO" | "DEBITO" | null;
    procesandoHasta: Date | null;
  }

  /** INSERT del comprobante y sus líneas (en la transacción de emisión). Devuelve el id. */
  async function insertarDocumento(connection: any | null, d: DocumentoNuevo): Promise<number> {
    const medioPrincipal = d.mediosPago[0]?.tipo ?? "01";
    const creadaEn = new Date().toISOString();
    if (connection) {
      const [result] = await connection.query(
        `INSERT INTO facturas (idCompania, idCita, id_consulta, idPaciente, clave, consecutivo, fechaEmision, ambiente, subtotal, totalIva, total, estado, mensajeError, creadaEn,
          condicionVenta, tipoDocumento, idFacturaReferencia, motivoAnulacion, medioPago, montoRecibido, plazoCredito, xml_firmado, respuesta_hacienda,
          receptor_tipo_id, receptor_numero, receptor_nombre, receptor_correo, receptor_actividad, receptor_es_tercero, correo_copia_paciente,
          medios_pago, total_descuentos, hacienda_intentos, hacienda_post_realizado, hacienda_procesando_hasta, nota_efecto, efectos_aplicados, hacienda_origen_legado, idCaso)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, 0, ?)`,
        [d.idCompania, d.idCita, d.idConsulta, d.idPaciente, d.clave, d.consecutivo, d.fechaEmision, d.ambiente, d.resumen.totalVentaNeta, d.resumen.totalImpuesto, d.resumen.totalComprobante,
          d.estado, d.mensajeError, creadaEn, d.condicionVenta, d.tipoDocumento, d.idFacturaReferencia, d.motivoAnulacion, medioPrincipal, d.montoRecibido, d.plazoCredito, d.xmlFirmado,
          d.receptor.tipoIdentificacion, d.receptor.identificacion, recortarDetalle(d.receptor.nombre, LARGOS_RECEPTOR.nombre), d.receptor.correo, d.receptor.codigoActividad, d.receptor.esTercero ? 1 : 0, d.correoCopiaPaciente ? 1 : 0,
          JSON.stringify(d.mediosPago), d.resumen.totalDescuentos, d.procesandoHasta, d.notaEfecto, d.notaEfecto ? 0 : 1, d.idCaso ?? null]
      );
      const id = (result as any).insertId;
      await guardarLineasFactura(connection, id, d.lineas);
      return id;
    }
    const id = Math.max(0, ...localFacturas.map(f => f.id)) + 1;
    localFacturas.push({
      id, idCompania: d.idCompania, idCita: d.idCita, idConsulta: d.idConsulta, idPaciente: d.idPaciente, clave: d.clave, consecutivo: d.consecutivo,
      fechaEmision: d.fechaEmision, ambiente: d.ambiente as any, lineas: d.lineas, subtotal: d.resumen.totalVentaNeta, totalIva: d.resumen.totalImpuesto,
      total: d.resumen.totalComprobante, estado: d.estado as any, mensajeError: d.mensajeError, creadaEn, condicionVenta: d.condicionVenta,
      tipoDocumento: d.tipoDocumento as any, idFacturaReferencia: d.idFacturaReferencia, motivoAnulacion: d.motivoAnulacion, medioPago: medioPrincipal,
      montoRecibido: d.montoRecibido, plazoCredito: d.plazoCredito, idCaso: d.idCaso ?? null,
      ...({
        xmlFirmado: d.xmlFirmado, respuestaHacienda: null, receptorSnapshot: d.receptor, correoCopiaPaciente: d.correoCopiaPaciente,
        mediosPago: d.mediosPago, totalDescuentos: d.resumen.totalDescuentos, haciendaIntentos: 0, haciendaPostRealizado: false,
        haciendaProcesandoHasta: d.procesandoHasta, notaEfecto: d.notaEfecto, efectosAplicados: !d.notaEfecto
      } as any)
    });
    return id;
  }

  interface CambiosEnvio {
    estado?: string;
    mensajeError?: string | null;
    respuestaHacienda?: string | null;
    intentos?: number;
    consultas?: number;
    proximoIntento?: Date | null;
    ultimoIntento?: Date | null;
    errorDetalle?: string | null;
    postRealizado?: boolean;
    liberar?: boolean;
  }

  /**
   * Persiste el resultado de un intento de transmisión. undefined = no tocar ese campo.
   * Con `lease` la escritura solo se aplica si este proceso SIGUE teniendo el reclamo (si venció y
   * otro lo tomó, no pisa lo que el otro escribió). Devuelve si se aplicó.
   */
  async function guardarCambiosEnvio(id: number, c: CambiosEnvio, lease?: Date | null): Promise<boolean> {
    const errorDetalle = c.errorDetalle == null ? c.errorDetalle : String(c.errorDetalle).slice(0, 1000);
    if (dbConnected && pool) {
      const sets: string[] = [];
      const valores: any[] = [];
      const poner = (col: string, v: any) => { sets.push(`${col} = ?`); valores.push(v); };
      if (c.estado !== undefined) poner("estado", c.estado);
      if (c.mensajeError !== undefined) poner("mensajeError", c.mensajeError);
      if (c.respuestaHacienda) poner("respuesta_hacienda", c.respuestaHacienda);
      if (c.intentos !== undefined) poner("hacienda_intentos", c.intentos);
      if (c.consultas !== undefined) poner("hacienda_consultas", c.consultas);
      if (c.proximoIntento !== undefined) poner("hacienda_proximo_intento", c.proximoIntento);
      if (c.ultimoIntento !== undefined) poner("hacienda_ultimo_intento", c.ultimoIntento);
      if (errorDetalle !== undefined) poner("hacienda_error_detalle", errorDetalle);
      if (c.postRealizado !== undefined) poner("hacienda_post_realizado", c.postRealizado ? 1 : 0);
      if (c.liberar) sets.push("hacienda_procesando_hasta = NULL");
      if (sets.length === 0) return true;
      valores.push(id);
      if (lease) valores.push(lease);
      const [r] = await pool.query(`UPDATE facturas SET ${sets.join(", ")} WHERE id_factura = ?${lease ? " AND hacienda_procesando_hasta = ?" : ""}`, valores);
      return (r as any).affectedRows === 1;
    }
    const local: any = localFacturas.find(f => f.id === id);
    if (!local) return false;
    if (lease && !(local.haciendaProcesandoHasta && new Date(local.haciendaProcesandoHasta).getTime() === lease.getTime())) return false;
    if (c.consultas !== undefined) local.haciendaConsultas = c.consultas;
    if (c.estado !== undefined) local.estado = c.estado;
    if (c.mensajeError !== undefined) local.mensajeError = c.mensajeError;
    if (c.respuestaHacienda) local.respuestaHacienda = c.respuestaHacienda;
    if (c.intentos !== undefined) local.haciendaIntentos = c.intentos;
    if (c.proximoIntento !== undefined) local.haciendaProximoIntento = c.proximoIntento;
    if (c.ultimoIntento !== undefined) local.haciendaUltimoIntento = c.ultimoIntento;
    if (errorDetalle !== undefined) local.haciendaErrorDetalle = errorDetalle;
    if (c.postRealizado !== undefined) local.haciendaPostRealizado = c.postRealizado;
    if (c.liberar) local.haciendaProcesandoHasta = null;
    return true;
  }

  /** Forma que recibe el navegador: sin XML ni MensajeHacienda (pesan KB) y con nombres camelCase. */
  function documentoParaCliente(doc: any, lineas?: any[]): any {
    if (!doc) return doc;
    const { xml_firmado, respuesta_hacienda, xmlFirmado, respuestaHacienda, receptorSnapshot, ...resto } = doc;
    const snap = receptorGuardado(doc);
    const fecha = (v: any) => (v == null ? null : v instanceof Date ? v.toISOString() : String(v));
    let mediosPago: any = leerCampo(doc, "medios_pago", "mediosPago");
    if (typeof mediosPago === "string") {
      try { mediosPago = JSON.parse(mediosPago); } catch { mediosPago = null; }
    }
    return {
      ...resto,
      idConsulta: doc.idConsulta ?? doc.id_consulta ?? null,
      idCaso: doc.idCaso ?? null,
      lineas: lineas ?? (typeof doc.lineas === "string" ? JSON.parse(doc.lineas) : doc.lineas) ?? [],
      receptorNombre: snap?.nombre ?? doc.receptorNombre ?? null,
      receptorIdentificacion: snap?.identificacion ?? doc.receptorIdentificacion ?? null,
      receptorTipoIdentificacion: snap?.tipoIdentificacion ?? doc.receptorTipoIdentificacion ?? null,
      receptorCorreo: snap?.correo ?? null,
      receptorActividad: snap?.codigoActividad ?? null,
      receptorEsTercero: snap?.esTercero ?? false,
      correoCopiaPaciente: !!Number(leerCampo(doc, "correo_copia_paciente", "correoCopiaPaciente") ?? 0),
      mediosPago: Array.isArray(mediosPago) ? mediosPago : null,
      totalDescuentos: Number(leerCampo(doc, "total_descuentos", "totalDescuentos") ?? 0),
      haciendaIntentos: Number(leerCampo(doc, "hacienda_intentos", "haciendaIntentos") ?? 0),
      haciendaConsultas: Number(leerCampo(doc, "hacienda_consultas", "haciendaConsultas") ?? 0),
      haciendaProximoIntento: fecha(leerCampo(doc, "hacienda_proximo_intento", "haciendaProximoIntento")),
      haciendaUltimoIntento: fecha(leerCampo(doc, "hacienda_ultimo_intento", "haciendaUltimoIntento")),
      haciendaErrorDetalle: leerCampo(doc, "hacienda_error_detalle", "haciendaErrorDetalle") ?? null,
      correoEnviado: Number(leerCampo(doc, "correo_enviado", "correoEnviado") ?? 0) === 1,
      correoEnviadoEn: fecha(leerCampo(doc, "correo_enviado_en", "correoEnviadoEn")),
      correoError: leerCampo(doc, "correo_error", "correoError") ?? null
    };
  }

  /** Firma con la política de parametros_sistema. Lanza si falla (nada salió todavía del servidor). */
  async function firmarComprobante(xml: string, cert: CertificadoEmpresa, p: ParametrosFacturacion): Promise<string> {
    return firmarXadesEpes(xml, cert.p12Base64, cert.pin, p.politicaFirma);
  }

  /** Prefijo del aviso de un comprobante que Hacienda recibió y todavía no resuelve tras muchas consultas. */
  const AVISO_HACIENDA_NO_RESPONDE = "Hacienda aún no responde sobre este comprobante";

  /**
   * Un ciclo de transmisión de un comprobante ya guardado (lo usan el intento sincrónico y la cola).
   * Quien llama ya tiene el reclamo (`lease`); toda escritura es condicional a seguir teniéndolo.
   * Nunca firma: transmite el XML firmado guardado. Nunca reenvía lo que pudo haber llegado:
   * consulta por la clave y solo reenvía si Hacienda dice que no lo tiene (y nunca solo en un
   * comprobante anterior a la cola). El POST va precedido de una marca compare-and-set: dos
   * procesos nunca envían la misma clave, aunque un reclamo venza. Nunca lanza.
   */
  async function ejecutarCicloEnvio(id: number, lease: Date): Promise<void> {
    let estadoAnterior = "";
    let estadoNuevo = "";
    let p: ParametrosFacturacion | null = null;
    let intentos = 0;
    let consultas = 0;
    let accion: ReturnType<typeof decidirAccionCola> = "NINGUNA";
    try {
      const doc = await cargarFacturaPorId(id);
      if (!doc) return;
      estadoAnterior = String(doc.estado);
      estadoNuevo = estadoAnterior;
      p = await parametrosFacturacion();
      const pp = p;
      const ahora = new Date();
      intentos = Number(leerCampo(doc, "hacienda_intentos", "haciendaIntentos")) || 0;
      consultas = Number(leerCampo(doc, "hacienda_consultas", "haciendaConsultas")) || 0;
      const postRealizado = !!Number(leerCampo(doc, "hacienda_post_realizado", "haciendaPostRealizado") ?? 0);
      const legado = !!Number(leerCampo(doc, "hacienda_origen_legado", "haciendaOrigenLegado") ?? 0);
      // ¿Pudo haber llegado un POST anterior de esta clave? (un comprobante legado no lleva registro)
      const postPrevio = legado || !!leerCampo(doc, "hacienda_ultimo_post", "haciendaUltimoPost");
      const xmlFirmado: string | null = leerCampo(doc, "xml_firmado", "xmlFirmado") ?? null;
      accion = decidirAccionCola({ estado: estadoAnterior, postRealizado, intentos, tieneXmlFirmado: !!xmlFirmado }, pp.cola.maxIntentos);
      const enCola = estadoAnterior === "PENDIENTE";

      const guardar = async (c: CambiosEnvio): Promise<boolean> => {
        const ok = await guardarCambiosEnvio(id, { ...c, liberar: true }, lease);
        if (ok && c.estado) estadoNuevo = c.estado;
        return ok;
      };
      // Falla de ENVÍO (nada llegó a Hacienda): cuenta como intento de envío, con espera creciente.
      const falloEnvio = (mensaje: string, detalle: string, extra: CambiosEnvio = {}) => guardar({
        intentos: intentos + 1, ultimoIntento: ahora, proximoIntento: calcularProximoIntento(intentos + 1, ahora, pp.cola),
        errorDetalle: detalle, ...(enCola || extra.estado ? { mensajeError: mensaje } : {}), ...extra
      });
      // Consulta sin respuesta útil: NUNCA se agota. Tras maxIntentos consultas se avisa en pantalla
      // (y un PENDIENTE cuyo POST pudo llegar pasa a ERROR con la marca de envío incierto).
      const sinRespuesta = (detalle: string, mensajeEnCola?: string) => {
        const n = consultas + 1;
        const r = estadoSinRespuesta(estadoAnterior, n, pp.cola.maxIntentos);
        const mensaje = r.aviso === "ENVIO_INCIERTO"
          ? `${MARCA_ENVIO_INCIERTO} no se pudo confirmar si Hacienda recibió este comprobante (${detalle}). El sistema lo seguirá consultando; no lo vuelva a emitir.`
          : r.aviso === "HACIENDA_NO_RESPONDE"
          ? `${AVISO_HACIENDA_NO_RESPONDE} (${n} consultas). El sistema lo seguirá consultando.`
          : enCola ? mensajeEnCola : undefined;
        return guardar({
          consultas: n, ultimoIntento: ahora, proximoIntento: calcularProximoIntento(n, ahora, pp.cola), errorDetalle: detalle,
          ...(r.estado !== estadoAnterior ? { estado: r.estado } : {}), ...(mensaje ? { mensajeError: mensaje } : {})
        });
      };
      const falloPrevio = (mensaje: string, detalle: string) => accion === "CONSULTAR" ? sinRespuesta(detalle, mensaje) : falloEnvio(mensaje, detalle);

      if (accion === "NINGUNA") { await guardar({}); return; }
      if (accion === "AGOTADO") {
        const ultimo = leerCampo(doc, "hacienda_error_detalle", "haciendaErrorDetalle");
        await guardar({ estado: "ERROR", proximoIntento: null, mensajeError: `No se pudo transmitir a Hacienda después de ${intentos} intentos${ultimo ? ` (${ultimo})` : ""}. Corrija la configuración y use «Reintentar envío».` });
        return;
      }
      // La empresa de plataforma nunca transmite (también desde la cola).
      if (esCompaniaPlataforma(doc.idCompania)) {
        await guardar({ ...(enCola ? { estado: "ERROR" } : {}), mensajeError: MENSAJE_PLATAFORMA_SIN_COMPROBANTES, proximoIntento: null });
        return;
      }
      const company = await fetchCompanyById(doc.idCompania);
      if (!company) { await falloPrevio("En cola: no se encontró la empresa.", "Empresa no encontrada"); return; }
      const credenciales = await cargarCredencialesAtv(doc.idCompania);
      if (!credenciales) { await falloPrevio("En cola: la empresa no tiene credenciales ATV configuradas. Se reintentará automáticamente.", "Sin credenciales ATV"); return; }
      if (credenciales.ambiente !== doc.ambiente) {
        await falloPrevio(`En cola: el comprobante es de ${doc.ambiente} y la empresa está configurada en ${credenciales.ambiente}. Vuelva a ese ambiente para transmitirlo.`, "Ambiente distinto");
        return;
      }
      let endpoints: EndpointsHacienda;
      let token: string;
      try {
        endpoints = await endpointsHaciendaPara(credenciales.ambiente);
        token = await tokenHacienda(doc.idCompania, credenciales, endpoints, pp.fetchTimeoutMs);
      } catch (err: any) {
        const detalle = err?.name === "TimeoutError" ? "tiempo de espera agotado" : (err?.message || String(err));
        await falloPrevio(`En cola: no se pudo iniciar sesión en Hacienda (${detalle}). Se reintentará automáticamente.`, detalle);
        return;
      }

      // Estado y mensaje según lo que dijo Hacienda en una consulta. El mensaje sigue las MISMAS
      // reglas que «Consultar estado» (estadoTrasConsulta): aviso de notas viejas cuyos efectos no se
      // aplicaron, efectos a revertir si se rechaza una nota ya aplicada, saldo a favor.
      const aplicarConsulta = async (consulta: EstadoHaciendaResultado, docBase: any = doc) => {
        const r = estadoTrasConsultaCola(consulta.estado, { legado });
        if (r.estado === null) {
          if (consulta.httpStatus === 401 || consulta.httpStatus === 403) invalidarTokenHacienda(doc.idCompania, credenciales);
          return sinRespuesta(consulta.detalleMensaje || "Consulta sin respuesta", "En cola: no se pudo consultar a Hacienda. Se reintentará automáticamente.");
        }
        const base: CambiosEnvio = { consultas: consultas + 1, ultimoIntento: ahora, respuestaHacienda: consulta.respuestaXmlBase64 };
        if (r.revisionManual) {
          return guardar({ ...base, estado: "ERROR", postRealizado: false, proximoIntento: null, errorDetalle: "Hacienda no tiene esta clave",
            mensajeError: "Comprobante anterior a la cola automática: Hacienda no tiene registro de esta clave. No se reenvía solo: revíselo y anúlelo (no requiere Nota de Crédito) o use «Reintentar envío»." });
        }
        if (r.estado === "PENDIENTE") {
          // Hacienda no lo tiene: el MISMO XML firmado se reenvía en el siguiente ciclo.
          return guardar({ ...base, estado: "PENDIENTE", postRealizado: false, proximoIntento: ahora, errorDetalle: "Hacienda no tiene esta clave",
            mensajeError: "En cola: Hacienda no tiene registro de este comprobante; se reenviará el mismo comprobante firmado." });
        }
        let mensaje = estadoTrasConsulta(docBase, consulta).mensajeError;
        if (r.estado === "ENVIADA") {
          const n = consultas + 1;
          if (mensaje && (mensaje.startsWith("En cola") || mensaje.startsWith(MARCA_ENVIO_INCIERTO) || mensaje.startsWith(AVISO_HACIENDA_NO_RESPONDE))) mensaje = null;
          const aviso = estadoSinRespuesta("ENVIADA", n, pp.cola.maxIntentos).aviso === "HACIENDA_NO_RESPONDE";
          return guardar({ ...base, estado: "ENVIADA", postRealizado: true, proximoIntento: calcularProximoIntento(n, ahora, pp.cola), errorDetalle: null,
            mensajeError: aviso && !mensaje ? `${AVISO_HACIENDA_NO_RESPONDE} (${n} consultas). El sistema lo seguirá consultando.` : mensaje });
        }
        return guardar({ ...base, estado: r.estado, postRealizado: true, proximoIntento: null, errorDetalle: null, mensajeError: mensaje });
      };

      if (accion === "CONSULTAR") {
        await aplicarConsulta(await consultarEstadoHacienda(endpoints, token, doc.clave, pp.fetchTimeoutMs));
        return;
      }

      // ENVIAR. Marca compare-and-set ANTES del POST: solo envía el proceso que la gana (estado
      // PENDIENTE, sin POST previo, con el reclamo vigente). Si el proceso muere a mitad, el
      // siguiente ciclo consulta la clave en vez de reenviar a ciegas.
      let marcado = false;
      if (dbConnected && pool) {
        const [r] = await pool.query(
          "UPDATE facturas SET hacienda_post_realizado = 1, hacienda_ultimo_post = ? WHERE id_factura = ? AND estado = 'PENDIENTE' AND hacienda_post_realizado = 0 AND hacienda_procesando_hasta = ?",
          [ahora, id, lease]
        );
        marcado = (r as any).affectedRows === 1;
      } else {
        const local: any = localFacturas.find(f => f.id === id);
        if (local && local.estado === "PENDIENTE" && !local.haciendaPostRealizado && local.haciendaProcesandoHasta && new Date(local.haciendaProcesandoHasta).getTime() === lease.getTime()) {
          local.haciendaPostRealizado = true;
          local.haciendaUltimoPost = ahora;
          marcado = true;
        }
      }
      if (!marcado) return; // otro proceso lo tomó o cambió: no se envía ni se toca nada

      const receptorXml = receptorParaXml(receptorGuardado(doc));
      let envio: Awaited<ReturnType<typeof enviarFacturaHacienda>> | null = null;
      let errorRed: any = null;
      try {
        envio = await enviarFacturaHacienda({
          endpoints, token, clave: doc.clave, fechaEmisionIso: doc.fechaEmision,
          tipoIdentificacionEmisor: company.tipoIdentificacion, cedulaEmisor: limpiarIdentificacion(company.identificacion),
          tipoIdentificacionReceptor: receptorXml?.tipoIdentificacion, cedulaReceptor: receptorXml?.identificacion,
          xmlFirmado: xmlFirmado as string, timeoutMs: pp.fetchTimeoutMs
        });
      } catch (err: any) {
        errorRed = err;
      }
      const clase = envio ? clasificarRespuestaEnvio(envio.status ?? null, envio.causa ?? null, { postPrevio }) : "INCIERTO";
      // Rechazo de la recepción (un 4xx sobre el contenido): reenviar el mismo XML no puede
      // funcionar, así que queda como RECHAZADA y se ofrece «Reintentar con clave nueva».
      const rechazoRecepcion = (detalle: string) => guardar({
        estado: "RECHAZADA", postRealizado: false, intentos: intentos + 1, ultimoIntento: ahora, proximoIntento: null, errorDetalle: detalle,
        mensajeError: `Hacienda rechazó la recepción del comprobante: ${detalle}. Corrija la causa y use «Reintentar con clave nueva».`
      });
      if (clase === "TOKEN_INVALIDO") {
        invalidarTokenHacienda(doc.idCompania, credenciales);
        await falloEnvio(`En cola: Hacienda no aceptó la sesión (${envio?.mensaje}). Se reintentará automáticamente.`, envio?.mensaje || "401", { postRealizado: false });
        return;
      }
      if (clase === "RECHAZO_RECEPCION") { await rechazoRecepcion(envio?.mensaje || "sin detalle"); return; }
      if (clase === "INCIERTO" || clase === "CONSULTAR_ANTES_DE_RECHAZAR") {
        const detalleCorte = errorRed ? (errorRed?.name === "TimeoutError" ? "tiempo de espera agotado" : errorRed?.message || String(errorRed)) : (envio?.mensaje || "sin respuesta");
        const consulta = await esperarResolucionHacienda(endpoints, token, doc.clave, pp.sondeo);
        if (consulta.estado === "no_encontrado") {
          // Un 4xx y Hacienda confirma que no lo tiene: rechazo real de la recepción.
          if (clase === "CONSULTAR_ANTES_DE_RECHAZAR") { await rechazoRecepcion(detalleCorte); return; }
          await falloEnvio(`En cola: el envío falló (${detalleCorte}) y Hacienda confirmó que no lo recibió. Se reintentará con el mismo comprobante firmado.`, detalleCorte, { postRealizado: false });
          return;
        }
        if (consulta.estado === "error") {
          await falloEnvio(`${MARCA_ENVIO_INCIERTO} se cortó la comunicación al enviarlo (${detalleCorte}) y no se pudo confirmar si Hacienda lo recibió. El sistema lo seguirá consultando; no lo vuelva a emitir.`, detalleCorte, { estado: "ERROR", postRealizado: true });
          return;
        }
        await aplicarConsulta(consulta);
        return;
      }
      // RECIBIDO o YA_RECIBIDO (clave repetida: ya lo tiene). Se escribe ENVIADA y, si es una Nota,
      // se aplican sus efectos de inmediato (no al final del sondeo).
      const okEnviada = await guardarCambiosEnvio(id, { estado: "ENVIADA", intentos: intentos + 1, consultas: 0, ultimoIntento: ahora, errorDetalle: null, mensajeError: null }, lease);
      if (!okEnviada) return;
      estadoNuevo = "ENVIADA";
      await aplicarEfectosNota(id);
      const docEnviada = (await cargarFacturaPorId(id)) ?? { ...doc, estado: "ENVIADA" };
      const consulta = await esperarResolucionHacienda(endpoints, token, doc.clave, pp.sondeo);
      if (consulta.estado === "no_encontrado" || consulta.estado === "error") {
        // Recién recibido: todavía no aparece o no se pudo consultar. Sigue ENVIADA; la cola consulta.
        await guardar({ postRealizado: true, consultas: 0, proximoIntento: calcularProximoIntento(1, ahora, pp.cola) });
        return;
      }
      consultas = 0;
      await aplicarConsulta(consulta, docEnviada);
    } catch (err: any) {
      // Una excepción determinística no debe repetirse en cada vuelta: cuenta como intento (de envío
      // o de consulta, según lo que tocaba) y espera según el backoff.
      const detalle = err?.message || String(err);
      console.error(`[Hacienda] Error en el ciclo de envío del comprobante ${id}:`, detalle);
      const ahora = new Date();
      const n = (accion === "CONSULTAR" ? consultas : intentos) + 1;
      await guardarCambiosEnvio(id, {
        ...(accion === "CONSULTAR" ? { consultas: n } : { intentos: n }), ultimoIntento: ahora,
        ...(p ? { proximoIntento: calcularProximoIntento(n, ahora, p.cola) } : {}), errorDetalle: detalle, liberar: true
      }, lease).catch(() => {});
    } finally {
      if (estadoNuevo && estadoNuevo !== estadoAnterior) await trasCambioDeEstado(id, estadoAnterior, estadoNuevo);
    }
  }

  /**
   * Efectos de un cambio de estado (intento sincrónico, cola o «Consultar estado»):
   * - una Nota que Hacienda recibió aplica sus efectos (inventario, CxC, anulación) una sola vez;
   * - un comprobante que queda ACEPTADO se envía por correo al receptor (si la empresa lo tiene activo).
   * Nunca lanza.
   */
  async function trasCambioDeEstado(id: number, antes: string, despues: string): Promise<void> {
    try {
      if (despues === "ENVIADA" || despues === "ACEPTADA") await aplicarEfectosNota(id);
      if (despues === "RECHAZADA" && antes === "ENVIADA") await revertirSaldoFavorDeNota(id);
      if (despues === "ACEPTADA" && antes !== "ACEPTADA") {
        // En segundo plano: el correo (PDF + SMTP) no debe demorar la respuesta de la emisión.
        void enviarCorreoComprobante(id, true).catch(err => console.warn(`[Correo] Envío automático del comprobante ${id} falló:`, err?.message || err));
      }
    } catch (err: any) {
      console.error(`[Hacienda] Error aplicando efectos del comprobante ${id}:`, err?.message || err);
    }
  }

  /**
   * Efectos locales de una Nota recibida por Hacienda (ENVIADA/ACEPTADA), aplicados UNA vez: la
   * bandera efectos_aplicados pasa de 0 a 1 con un UPDATE condicional dentro de la misma transacción.
   * Si el proceso se cae antes, la cola barre las notas recibidas con efectos pendientes.
   */
  async function aplicarEfectosNota(idNota: number): Promise<void> {
    const nota: any = await cargarFacturaPorId(idNota);
    if (!nota || (nota.tipoDocumento !== "02" && nota.tipoDocumento !== "03")) return;
    if (nota.estado !== "ENVIADA" && nota.estado !== "ACEPTADA") return;
    const efecto = leerCampo(nota, "nota_efecto", "notaEfecto");
    const aplicados = leerCampo(nota, "efectos_aplicados", "efectosAplicados");
    if (!efecto || aplicados === undefined || !!Number(aplicados) || aplicados === true) return;
    const factura = await cargarFacturaPorId(nota.idFacturaReferencia);
    if (!factura || factura.idCompania !== nota.idCompania) return;
    const lineas = await lineasDeFactura(nota);
    const motivo = String(nota.motivoAnulacion || "");
    const total = Number(nota.total) || 0;
    let saldoAFavor = 0;
    const aplicar = async (connection: any | null) => {
      if (efecto === "ANULACION") {
        await aplicarAnulacion(connection, factura, lineas, motivo);
      } else if (efecto === "CREDITO") {
        await moverStockPorNota(connection, factura.idCompania, lineas, 1, `Nota de Crédito ${nota.consecutivo} sobre ${factura.consecutivo}`, motivo);
        if (factura.condicionVenta === "02") {
          const ajuste = await ajustarCxcPorNota(connection, factura, -total, idNota);
          saldoAFavor = ajuste.saldoAFavor;
          // Lo acreditado de más es dinero del cliente: queda registrado, en la misma transacción
          // (con BD ya lo registró sp_cxc_aplicar_credito_nota).
          if (saldoAFavor > 0 && !connection) {
            await crearSaldoFavor(null, { idCompania: factura.idCompania, idPaciente: factura.idPaciente, origen: "NOTA_CREDITO", idFacturaOrigen: idNota, idCuentaCobrarOrigen: ajuste.idCuenta, monto: saldoAFavor });
          }
        }
      } else if (efecto === "DEBITO") {
        await moverStockPorNota(connection, factura.idCompania, lineas, -1, `Nota de Débito ${nota.consecutivo} sobre ${factura.consecutivo}`, motivo);
        if (factura.condicionVenta === "02") await ajustarCxcPorNota(connection, factura, total);
      }
    };
    try {
      if (dbConnected && pool) {
        const connection = await pool.getConnection();
        try {
          await connection.beginTransaction();
          const [r] = await connection.query("UPDATE facturas SET efectos_aplicados = 1 WHERE id_factura = ? AND efectos_aplicados = 0 AND estado IN ('ENVIADA', 'ACEPTADA')", [idNota]);
          if ((r as any).affectedRows !== 1) {
            await connection.rollback();
            return;
          }
          await aplicar(connection);
          await connection.commit();
        } catch (err) {
          await connection.rollback().catch(() => {});
          throw err;
        } finally {
          connection.release();
        }
      } else {
        if (nota.efectosAplicados) return;
        nota.efectosAplicados = true;
        await aplicar(null);
      }
    } catch (err: any) {
      await guardarCambiosEnvio(idNota, { mensajeError: `Hacienda recibió esta nota, pero no se pudo aplicar su efecto en inventario/cuenta por cobrar (${err?.message || err}): ajústelo a mano.` });
      return;
    }
    if (saldoAFavor > 0) {
      await guardarCambiosEnvio(idNota, { mensajeError: `${MARCA_SALDO_A_FAVOR} ₡${saldoAFavor.toLocaleString("es-CR")} — lo acreditado superó lo que quedaba por cobrar de la factura. Quedó registrado como saldo a favor del cliente en Cuentas por Cobrar: aplíquelo a otra factura o devuélvalo desde ahí.` });
    } else if (nota.mensajeError === AVISO_EFECTOS_NO_APLICADOS) {
      await guardarCambiosEnvio(idNota, { mensajeError: null });
    }
  }

  /**
   * Una Nota de Crédito ya aplicada (ENVIADA) que Hacienda termina rechazando: el saldo a favor que
   * generó queda sin respaldo. Si nadie lo ha usado se revierte; si ya se aplicó o se devolvió en
   * parte, se deja y se avisa en el comprobante que requiere revisión manual. Nunca lanza.
   */
  async function revertirSaldoFavorDeNota(idNota: number): Promise<void> {
    try {
      const nota: any = await cargarFacturaPorId(idNota);
      if (!nota || nota.tipoDocumento !== "03") return;
      // (con `as` para que TS no estreche el tipo: se modifica dentro de la transacción)
      let resultado = "SIN_SALDO" as "SIN_SALDO" | "REVERTIDO" | "EN_USO";
      let monto = 0;
      if (dbConnected && pool) {
        // sp_saldo_favor_revertir_nota decide qué se revierte (solo lo que nadie ha usado) en una transacción
        // que puede repetirse por un interbloqueo.
        await enTransaccion(async connection => {
          await fijarUsuarioAuditoria(connection, USUARIO_SISTEMA);
          const r = primeraFila(await llamarProcedimiento(connection, "sp_saldo_favor_revertir_nota", [nota.idCompania, idNota, USUARIO_SISTEMA]));
          resultado = r.resultado;
          monto = Number(r.monto) || 0;
        });
      } else {
        for (const s of localSaldosFavor.filter(x => x.origen === "NOTA_CREDITO" && x.idFacturaOrigen === idNota && x.idCompania === nota.idCompania && x.estado !== "REVERTIDO")) {
          monto += s.monto;
          if (puedeRevertirSaldoFavor(s)) {
            Object.assign(s, { estado: "REVERTIDO", saldoDisponible: 0 });
            if (resultado !== "EN_USO") resultado = "REVERTIDO";
          } else {
            resultado = "EN_USO";
          }
        }
      }
      if (resultado === "SIN_SALDO") return;
      const aviso = resultado === "REVERTIDO"
        ? `Se revirtió el saldo a favor del cliente (₡${monto.toLocaleString("es-CR")}) que esta nota había generado.`
        : `El saldo a favor del cliente que esta nota generó (₡${monto.toLocaleString("es-CR")}) ya se aplicó o devolvió en parte: revíselo a mano en Cuentas por Cobrar.`;
      const actual = (await cargarFacturaPorId(idNota))?.mensajeError;
      await guardarCambiosEnvio(idNota, { mensajeError: actual ? `${actual} — ${aviso}` : aviso });
    } catch (err: any) {
      console.error(`[CxC] No se pudo revertir el saldo a favor de la nota ${idNota}:`, err?.message || err);
    }
  }

  /** Intento sincrónico después de guardar (con el reclamo `lease`): devuelve el comprobante actualizado. */
  async function transmitirYRecargar(id: number, lease: Date): Promise<any> {
    await ejecutarCicloEnvio(id, lease);
    const doc = await cargarFacturaPorId(id);
    return documentoParaCliente(doc, doc ? await lineasDeFactura(doc) : []);
  }

  // --- Cola en segundo plano ---
  let colaEnCurso = false;

  /**
   * Toma un lote de comprobantes por transmitir o consultar y procesa cada uno. Cada fila se
   * RECLAMA con un UPDATE condicional (affectedRows === 1): dos procesos nunca trabajan la misma.
   * Se saltan las empresas que no están ACTIVA y la empresa de plataforma. Solo con BD. Además
   * barre las Notas recibidas cuyos efectos quedaron sin aplicar y los correos automáticos que un
   * proceso caído dejó "en curso".
   */
  async function procesarColaHacienda(): Promise<void> {
    if (colaEnCurso || !dbConnected || !pool) return;
    colaEnCurso = true;
    try {
      const p = await parametrosFacturacion();
      const ahora = new Date();
      const [rows] = await pool.query(
        `SELECT f.id_factura FROM facturas f JOIN companias c ON c.id_compania = f.idCompania
          WHERE (f.estado IN ('PENDIENTE', 'ENVIADA') OR (f.estado = 'ERROR' AND f.hacienda_post_realizado = 1))
            AND f.ambiente IN ('SANDBOX', 'PRODUCCION') AND f.xml_firmado IS NOT NULL
            AND (f.hacienda_proximo_intento IS NULL OR f.hacienda_proximo_intento <= ?)
            AND (f.hacienda_procesando_hasta IS NULL OR f.hacienda_procesando_hasta < ?)
            AND c.estadoSaas = 'ACTIVA' AND f.idCompania <> ?
          ORDER BY f.hacienda_proximo_intento IS NOT NULL, f.hacienda_proximo_intento, f.id_factura
          LIMIT ?`,
        [ahora, ahora, idCompaniaPlataforma(), p.cola.lote]
      );
      for (const r of rows as any[]) {
        const lease = nuevaLease(p.cola.bloqueoSeg);
        const [reclamo] = await pool.query(
          `UPDATE facturas SET hacienda_procesando_hasta = ? WHERE id_factura = ?
            AND (hacienda_procesando_hasta IS NULL OR hacienda_procesando_hasta < ?)
            AND estado IN ('PENDIENTE', 'ENVIADA', 'ERROR')`,
          [lease, r.id_factura, new Date()]
        );
        if ((reclamo as any).affectedRows !== 1) continue;
        await ejecutarCicloEnvio(r.id_factura, lease);
      }

      // Notas que Hacienda recibió y cuyos efectos no se aplicaron (el proceso se cayó en medio).
      const [notas] = await pool.query(
        `SELECT id_factura FROM facturas WHERE tipoDocumento IN ('02', '03') AND estado IN ('ENVIADA', 'ACEPTADA')
            AND efectos_aplicados = 0 AND nota_efecto IS NOT NULL LIMIT ?`,
        [p.cola.lote]
      );
      for (const n of notas as any[]) await aplicarEfectosNota(n.id_factura);

      // Correos automáticos "en curso" con un reclamo vencido: el proceso que los tomó se cayó.
      const [correos] = await pool.query(
        `SELECT id_factura FROM facturas WHERE estado = 'ACEPTADA' AND correo_enviado = 2
            AND (correo_reclamado_en IS NULL OR correo_reclamado_en < ?) LIMIT ?`,
        [new Date(Date.now() - p.correoBloqueoSeg * 1000), p.cola.lote]
      );
      for (const c of correos as any[]) {
        await enviarCorreoComprobante(c.id_factura, true).catch(err => console.warn(`[Correo] Reenvío automático del comprobante ${c.id_factura} falló:`, err?.message || err));
      }
    } catch (err: any) {
      console.error("[Hacienda] Cola de transmisión:", err?.message || err);
    } finally {
      colaEnCurso = false;
    }
  }

  /** Programa la cola con el intervalo vigente de parametros_sistema (se relee en cada vuelta). */
  async function programarColaHacienda(): Promise<void> {
    await procesarColaHacienda();
    let intervaloSeg = PARAMETROS_FACTURACION_SIN_BD.cola.intervaloSeg;
    try {
      intervaloSeg = (await parametrosFacturacion()).cola.intervaloSeg;
    } catch (err: any) {
      console.warn("[Hacienda] Cola: parámetros incompletos, se reintenta con el intervalo por omisión:", err?.message || err);
    }
    setTimeout(() => { programarColaHacienda().catch(() => {}); }, intervaloSeg * 1000);
  }

  /** "Efectivo ₡5 000,00 · Tarjeta ₡3 000,00" con las descripciones del catálogo de la BD. */
  async function textoMediosPago(doc: any): Promise<string | null> {
    if (doc.condicionVenta === "02") return null;
    let catalogo: EntradaCatalogo[] = [];
    try { catalogo = await catalogosHacienda(); } catch { /* sin catálogo se muestran los códigos */ }
    const nombre = (tipo: string) => catalogo.find(e => e.tipo === "MEDIO_PAGO" && e.codigo === tipo)?.descripcion ?? tipo;
    const medios: MedioPagoComprobante[] = Array.isArray(doc.mediosPago) && doc.mediosPago.length > 0 ? doc.mediosPago : [{ tipo: doc.medioPago || "01", monto: Number(doc.total) }];
    if (medios.length === 1) return nombre(medios[0].tipo);
    return medios.map(m => `${nombre(m.tipo)} ₡${Number(m.monto).toLocaleString("es-CR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`).join(" · ");
  }

  // --- Correo del comprobante (manual y automático al quedar ACEPTADO) ---

  /**
   * Envía el comprobante por correo al receptor: PDF + XML firmado + MensajeHacienda (lo que haya).
   * El destinatario es el correo del receptor guardado en el comprobante (el paciente o el tercero
   * a quien se facturó), con copia al paciente si se pidió. `automatico`: solo comprobantes
   * ACEPTADOS reales (nunca PRUEBAS_LOCAL/SIMULADA), una sola vez, si la empresa lo tiene activo;
   * nunca lanza por falta de correo o SMTP: lo anota en correo_error.
   */
  async function enviarCorreoComprobante(id: number, automatico: boolean): Promise<any> {
    const falla = (mensaje: string, status = 400) => Object.assign(new Error(mensaje), { status });
    const factura: any = await cargarFacturaPorId(id);
    if (!factura) throw falla("Factura no encontrada.", 404);
    const idCompania = factura.idCompania;

    if (automatico) {
      if (factura.estado !== "ACEPTADA" || factura.ambiente === "PRUEBAS_LOCAL" || esCompaniaPlataforma(idCompania)) return null;
      // Un comprobante anterior a la cola que se resuelve ahora no dispara un correo sorpresa.
      if (Number(leerCampo(factura, "hacienda_origen_legado", "haciendaOrigenLegado") ?? 0)) return null;
      const { correoAutomatico } = await estadoConfigEmision(idCompania);
      if (!correoAutomatico) return null;
    }

    factura.lineas = await lineasDeFactura(factura);
    // Estas dos conservan el nombre snake_case del esquema original de Hacienda; se exponen en
    // camelCase aquí, que es el único punto que las consume (los adjuntos del correo).
    factura.xmlFirmado = factura.xmlFirmado ?? factura.xml_firmado ?? null;
    factura.respuestaHacienda = factura.respuestaHacienda ?? factura.respuesta_hacienda ?? null;

    let company: Company | undefined;
    let paciente: Patient | undefined;
    let smtpConfig: CompaniaSmtpConfig | undefined;
    if (dbConnected && pool) {
      company = await fetchCompanyById(idCompania);
      const [pacienteRows] = await pool.query("SELECT * FROM pacientes WHERE id_paciente = ? AND idCompania = ?", [factura.idPaciente, idCompania]);
      paciente = (pacienteRows as any[]).map(row => normalizeRow(row, 'id_paciente'))[0];
      const [smtpRows] = await pool.query("SELECT * FROM compania_smtp_config WHERE idCompania = ?", [idCompania]);
      const smtpRow = (smtpRows as any[])[0];
      smtpConfig = smtpRow ? { ...smtpRow, activo: !!smtpRow.activo } : undefined;
    } else {
      company = localCompanies.find(c => c.id === idCompania);
      paciente = localPatients.find(p => p.id === factura.idPaciente && p.idCompania === idCompania);
      smtpConfig = localSmtpConfigs.find(s => s.idCompania === idCompania);
    }
    if (!company) throw falla("Empresa no encontrada.", 404);
    const receptor = receptorGuardado(factura) ?? (paciente ? receptorDesdePaciente(paciente) : null);
    const destino = receptor?.correo || (!receptor?.esTercero ? paciente?.correoElectronico : null) || null;
    const copiaPaciente = !!Number(leerCampo(factura, "correo_copia_paciente", "correoCopiaPaciente") ?? 0)
      && paciente?.correoElectronico && paciente.correoElectronico !== destino ? paciente.correoElectronico : null;

    const anotarError = async (mensaje: string) => {
      if (dbConnected && pool) await pool.query("UPDATE facturas SET correo_enviado = 0, correo_error = ? WHERE id_factura = ?", [mensaje.slice(0, 500), id]);
      else Object.assign(factura, { correoEnviado: 0, correoError: mensaje });
    };
    const problema = !receptor ? "No se encontró el receptor del comprobante."
      : !destino ? (receptor.esTercero ? "El receptor (tercero) no tiene un correo electrónico registrado." : "El paciente no tiene un correo electrónico registrado.")
      : (!smtpConfig || !smtpConfig.activo) ? "Las notificaciones SMTP no están activas para esta empresa." : null;
    if (problema) {
      if (automatico) { await anotarError(problema); return null; }
      throw falla(problema);
    }

    // Envío automático: se reclama con un UPDATE condicional (0 → 2 "en curso") para no enviarlo dos veces.
    // El reclamo lleva fecha: si el proceso que lo tomó se cae, la cola lo recupera cuando vence
    // hacienda_correo_bloqueo_seg (correoReclamable). En operación normal se envía una sola vez.
    if (automatico) {
      const { correoBloqueoSeg } = await parametrosFacturacion();
      const ahora = new Date();
      if (dbConnected && pool) {
        const [r] = await pool.query(
          `UPDATE facturas SET correo_enviado = 2, correo_reclamado_en = ? WHERE id_factura = ?
             AND (correo_enviado = 0 OR (correo_enviado = 2 AND (correo_reclamado_en IS NULL OR correo_reclamado_en < ?)))`,
          [ahora, id, new Date(ahora.getTime() - correoBloqueoSeg * 1000)]
        );
        if ((r as any).affectedRows !== 1) return null;
      } else {
        const local: any = localFacturas.find(f => f.id === id);
        if (!local || !correoReclamable(Number(local.correoEnviado) || 0, local.correoReclamadoEn ? new Date(local.correoReclamadoEn) : null, ahora, correoBloqueoSeg)) return null;
        local.correoEnviado = 2;
        local.correoReclamadoEn = ahora;
      }
    }

    // Lo que ven la plantilla y el PDF: el receptor real (paciente o tercero) y, si es un tercero,
    // el nombre del paciente atendido.
    const receptorPlantilla = { ...(paciente || {}), nombreCompleto: receptor!.nombre, identificacion: receptor!.identificacion || "", correoElectronico: destino } as Patient;
    const vista = documentoParaCliente(factura, factura.lineas);
    const facturaPlantilla = { ...vista, pacienteNombre: receptor!.esTercero ? paciente?.nombreCompleto ?? null : null, mediosPagoTexto: await textoMediosPago(vista) };
    const rendered = renderFacturaEmail({ company, patient: receptorPlantilla, factura: facturaPlantilla });

    // Adjuntos: el PDF va siempre, incluso en facturas simuladas — es el comprobante que el
    // receptor archiva. Los dos XML solo si existen (el firmado y el MensajeHacienda).
    try {
      const adjuntosFactura: AdjuntoEmail[] = [];
      const pdfFactura = await generarPdfDesdeHtml(renderFacturaPdf({ company, patient: receptorPlantilla, factura: facturaPlantilla }), `comprobante ${factura.consecutivo}`);
      if (pdfFactura) adjuntosFactura.push({ filename: `comprobante-${factura.consecutivo}.pdf`, content: pdfFactura, contentType: "application/pdf" });
      if (factura.xmlFirmado) adjuntosFactura.push({ filename: `comprobante-${factura.consecutivo}.xml`, content: factura.xmlFirmado, contentType: "application/xml" });
      if (factura.respuestaHacienda) {
        // Hacienda la devuelve en base64; se adjunta ya decodificada para que se pueda abrir.
        adjuntosFactura.push({ filename: `respuesta-hacienda-${factura.consecutivo}.xml`, content: Buffer.from(factura.respuestaHacienda, "base64"), contentType: "application/xml" });
      }
      await sendMail(smtpConfig!, {
        to: destino!,
        ...(copiaPaciente ? { cc: copiaPaciente } : {}),
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        attachments: adjuntosFactura
      });
    } catch (err: any) {
      await anotarError(`No se pudo enviar el correo: ${err?.message || err}`);
      if (automatico) return null;
      throw err;
    }

    if (dbConnected && pool) {
      await pool.query("UPDATE facturas SET correo_enviado = 1, correo_enviado_en = ?, correo_error = NULL WHERE id_factura = ?", [new Date(), id]);
    } else {
      const local: any = localFacturas.find(f => f.id === id);
      if (local) Object.assign(local, { correoEnviado: 1, correoEnviadoEn: new Date().toISOString(), correoError: null });
    }

    const log: any = {
      idCompania,
      idCita: null,
      idConsulta: null,
      tipo: "FACTURA",
      destinatario: copiaPaciente ? `${destino}, ${copiaPaciente}` : destino,
      asunto: rendered.subject,
      cuerpo: rendered.text,
      enviadoEn: new Date().toISOString()
    };
    if (dbConnected && pool) {
      const [result] = await pool.query(
        "INSERT INTO notification_logs (idCompania, idCita, idConsulta, tipo, destinatario, asunto, cuerpo, enviadoEn) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [log.idCompania, log.idCita, log.idConsulta, log.tipo, log.destinatario, log.asunto, log.cuerpo, log.enviadoEn]
      );
      log.id = (result as any).insertId;
    } else {
      log.id = Math.max(0, ...localLogs.map(item => item.id), 0) + 1;
      localLogs.push(log);
    }
    return log;
  }

  // --- Consultas a Hacienda (API pública y comprobantes emitidos) ---
  // Todo acotado a la empresa de la sesión; las URLs y límites salen de parametros_sistema.

  /** Responde un error de las consultas a Hacienda con el código adecuado y un mensaje legible. */
  function responderErrorHacienda(res: express.Response, err: any, contexto: string) {
    if (err instanceof HaciendaPublicaError) return res.status(err.status).json({ error: mensajeErrorPublico(err) });
    if (err instanceof ParametroFaltanteError) return res.status(503).json({ error: mensajeErrorPublico(err) });
    console.error(`[Hacienda] ${contexto}:`, err?.message || err);
    return res.status(500).json({ error: `No se pudo completar la consulta (${err?.message || err}).` });
  }

  async function buscarCabysNormalizado(q: string) {
    const [base, max] = await Promise.all([parametroRequerido("hacienda_api_publica_url"), parametroEntero("hacienda_cabys_resultados_max")]);
    return buscarCabysHacienda(base, q, max);
  }

  // Proxy al catálogo oficial CABYS de Hacienda (evita CORS desde el navegador). Lo consume el
  // formulario de servicios de CompanySettings: devuelve un ARREGLO [{codigo, descripcion, impuesto}]
  // (ese archivo acepta un arreglo) y, como antes, [] ante términos cortos o fallas de Hacienda.
  app.get("/api/cabys", requireAuth, async (req, res) => {
    try {
      const q = String(req.query.q ?? "").trim();
      if (!q) return res.json([]);
      res.json((await buscarCabysNormalizado(q)).items);
    } catch (err: any) {
      if (err instanceof HaciendaPublicaError) return res.json([]);
      responderErrorHacienda(res, err, "Búsqueda CABYS");
    }
  });

  // Igual que /api/cabys pero con los errores visibles: { total, items: [{codigo, descripcion, impuesto}] }.
  app.get("/api/hacienda/cabys", requireAuth, async (req, res) => {
    try {
      res.json(await buscarCabysNormalizado(String(req.query.q ?? "")));
    } catch (err: any) {
      responderErrorHacienda(res, err, "Búsqueda CABYS");
    }
  });

  // ¿Existe este CABYS en el catálogo de Hacienda? { estado: EXISTE | NO_EXISTE | SIN_RESPUESTA, descripcion }.
  // Lo usa el formulario de servicios para avisar antes de guardar.
  app.get("/api/hacienda/cabys/verificar", requireAuth, async (req, res) => {
    try {
      const codigo = String(req.query.codigo ?? "").trim();
      if (!/^\d{13}$/.test(codigo)) return res.status(400).json({ error: "El código CABYS debe tener 13 dígitos." });
      const r = await verificarCabys(codigo);
      res.json({ estado: r.estado, descripcion: r.descripcion ?? "" });
    } catch (err: any) {
      responderErrorHacienda(res, err, "Verificación de CABYS");
    }
  });

  // CABYS sugeridos según el perfil de la empresa de la sesión, más los generales.
  app.get("/api/hacienda/cabys/sugeridos", requireAuth, async (req, res) => {
    try {
      if (!dbConnected || !pool) return res.json([]);
      const company = await fetchCompanyById(sessionOf(req).idCompania);
      const perfil = company?.perfilCompania;
      // 'Ambas' ve los dos perfiles; Legal solo los suyos (los generales son de salud); Spa solo los generales.
      const perfiles: string[] = perfil === "Ambas" ? ["Fisioterapia", "Nutrición"] : perfil === "Fisioterapia" || perfil === "Nutrición" || perfil === "Legal" ? [perfil] : [];
      if (perfil !== "Legal") perfiles.push("General");
      const [rows] = await pool.query(
        `SELECT codigo, descripcion, impuesto, perfil FROM cabys_sugeridos WHERE activo = 1 AND perfil IN (?) ORDER BY perfil = 'General', perfil, orden, id`,
        [perfiles]
      );
      res.json((rows as any[]).map(r => ({
        codigo: String(r.codigo),
        descripcion: String(r.descripcion),
        impuesto: r.impuesto == null ? null : Number(r.impuesto),
        perfil: String(r.perfil)
      })));
    } catch (err: any) {
      responderErrorHacienda(res, err, "CABYS sugeridos");
    }
  });

  /**
   * IVA sugerido para cada código de actividad: gana el prefijo activo más largo de actividades_iva.
   * Sin BD o sin la tabla (migración sin aplicar) todo queda en null, sin error.
   */
  async function ivaSugeridoPorActividad(codigos: string[]): Promise<Array<number | null>> {
    if (!dbConnected || !pool || codigos.length === 0) return codigos.map(() => null);
    let reglas: Array<{ prefijo: string; iva: number }>;
    try {
      const [rows] = await pool.query("SELECT prefijo, porcentajeIva FROM actividades_iva WHERE activo = 1");
      reglas = (rows as any[]).map(r => ({ prefijo: String(r.prefijo), iva: Number(r.porcentajeIva) }));
    } catch {
      return codigos.map(() => null);
    }
    return codigos.map(codigo => {
      const limpio = String(codigo || '').trim();
      const regla = reglas.filter(r => limpio.startsWith(r.prefijo)).sort((a, b) => b.prefijo.length - a.prefijo.length)[0];
      return regla ? regla.iva : null;
    });
  }

  async function contribuyenteConIva(identificacion: string) {
    const c = await consultarContribuyente(await parametroRequerido("hacienda_api_publica_url"), identificacion);
    const ivas = await ivaSugeridoPorActividad(c.actividades.map(a => a.codigo));
    return { ...c, actividades: c.actividades.map((a, i) => ({ ...a, ivaSugerido: ivas[i] })) };
  }

  app.get("/api/hacienda/contribuyente/:identificacion", requireAuth, async (req, res) => {
    try {
      res.json(await contribuyenteConIva(req.params.identificacion));
    } catch (err: any) {
      responderErrorHacienda(res, err, "Consulta de contribuyente");
    }
  });

  // Consulta pública para el registro de una empresa nueva (sin sesión): solo lo necesario para precargar el formulario.
  app.get("/api/public/hacienda/contribuyente/:identificacion", async (req, res) => {
    try {
      const c = await contribuyenteConIva(req.params.identificacion);
      res.json({
        nombre: c.nombre,
        tipoIdentificacion: c.tipoIdentificacion,
        actividades: c.actividades.map(a => ({ codigo: a.codigo, descripcion: a.descripcion, estado: a.estado, ivaSugerido: a.ivaSugerido }))
      });
    } catch (err: any) {
      responderErrorHacienda(res, err, "Consulta de contribuyente");
    }
  });

  // El tipo de cambio es el mismo para todas las empresas y cambia una vez al día: caché en memoria
  // por los minutos de hacienda_tipo_cambio_cache_min (parametros_sistema).
  let cacheTipoCambio: { datos: TipoCambio; consultadoEn: string; expira: number } | null = null;
  app.get("/api/hacienda/tipo-cambio", requireAuth, async (_req, res) => {
    try {
      if (!cacheTipoCambio || cacheTipoCambio.expira <= Date.now()) {
        const [base, minutos] = await Promise.all([parametroRequerido("hacienda_api_publica_url"), parametroEntero("hacienda_tipo_cambio_cache_min")]);
        const datos = await consultarTipoCambio(base);
        cacheTipoCambio = { datos, consultadoEn: new Date().toISOString(), expira: Date.now() + minutos * 60_000 };
      }
      res.json({ ...cacheTipoCambio.datos, consultadoEn: cacheTipoCambio.consultadoEn });
    } catch (err: any) {
      responderErrorHacienda(res, err, "Tipo de cambio");
    }
  });

  app.get("/api/hacienda/exoneracion/:autorizacion", requireAuth, async (req, res) => {
    try {
      res.json(await consultarExoneracion(await parametroRequerido("hacienda_api_publica_url"), req.params.autorizacion));
    } catch (err: any) {
      responderErrorHacienda(res, err, "Consulta de exoneración");
    }
  });

  /**
   * Credenciales y endpoints de Hacienda de la empresa de la sesión para consultar comprobantes.
   * Solo Administrador o Contador de la empresa. Responde y devuelve null si no se puede seguir.
   */
  async function prepararConsultaComprobantes(req: express.Request, res: express.Response): Promise<{ credenciales: CredencialesAtv; endpoints: EndpointsHacienda; idCompania: number } | null> {
    const session = sessionOf(req);
    if (session.rol !== "Administrador" && session.rol !== "Contador") {
      res.status(403).json({ error: "Solo un Administrador o un Contador de la empresa puede consultar los comprobantes en Hacienda." });
      return null;
    }
    const idCompania = session.idCompania;
    const credenciales = await cargarCredencialesAtv(idCompania);
    if (!credenciales) {
      res.status(400).json({ error: "La empresa no tiene configurado el usuario y la contraseña ATV de Hacienda (Personalizar Clínica → Hacienda)." });
      return null;
    }
    if (credenciales.ambiente === "PRUEBAS_LOCAL") {
      res.status(400).json({ error: "La empresa está en ambiente de pruebas locales: sus comprobantes nunca se envían a Hacienda, así que no hay nada que consultar.", ambiente: credenciales.ambiente });
      return null;
    }
    try {
      return { credenciales, endpoints: await endpointsHaciendaPara(credenciales.ambiente), idCompania };
    } catch (err: any) {
      res.status(503).json({ error: mensajeErrorPublico(err), ambiente: credenciales.ambiente });
      return null;
    }
  }

  // Comprobantes emitidos por la empresa según Hacienda, cruzados con las facturas locales.
  app.get("/api/hacienda/comprobantes", requireAuth, async (req, res) => {
    try {
      const prep = await prepararConsultaComprobantes(req, res);
      if (!prep) return;
      const { credenciales, endpoints, idCompania } = prep;
      const ambiente = credenciales.ambiente;

      const offsetCrudo = parseInt(String(req.query.offset ?? "0"), 10);
      const offset = Number.isInteger(offsetCrudo) && offsetCrudo >= 0 ? offsetCrudo : 0;
      const limit = await parametroEntero("hacienda_comprobantes_limite");

      const company = await fetchCompanyById(idCompania);
      const emisor = formatoEmisorHacienda(company?.tipoIdentificacion, company?.identificacion);
      if (!emisor) {
        return res.status(400).json({ error: "La identificación de la empresa no es válida para consultar en Hacienda (revise el tipo y el número de identificación).", ambiente });
      }

      let token: string;
      try {
        token = await tokenParaConsulta(idCompania, credenciales, endpoints);
      } catch (err: any) {
        return res.status(502).json({ error: `No se pudo iniciar sesión en Hacienda con el usuario ATV de la empresa (${err.message}).`, ambiente });
      }

      const lista = await listarComprobantesEmitidos({ token, ambiente, emisor, offset, limit, endpoints, timeoutMs: (await parametrosFacturacion()).fetchTimeoutMs });
      if (lista.errorCausa) {
        return res.status(502).json({ error: lista.errorCausa, ambiente });
      }

      // Cruce con las facturas locales de la MISMA empresa por clave.
      const claves = lista.items.map(i => i.clave);
      const locales = new Map<string, { id: number; consecutivo: string; total: number; estado: string; receptorNombre: string | null }>();
      if (claves.length > 0) {
        if (dbConnected && pool) {
          const [rows] = await pool.query(
            "SELECT f.id_factura, f.clave, f.consecutivo, f.total, f.estado, p.nombreCompleto AS receptorNombre FROM facturas f LEFT JOIN pacientes p ON p.id_paciente = f.idPaciente AND p.idCompania = f.idCompania WHERE f.idCompania = ? AND f.clave IN (?)",
            [idCompania, claves]
          );
          for (const r of rows as any[]) {
            locales.set(String(r.clave), { id: r.id_factura, consecutivo: String(r.consecutivo), total: Number(r.total), estado: String(r.estado), receptorNombre: r.receptorNombre ?? null });
          }
        } else {
          for (const f of localFacturas.filter(f => f.idCompania === idCompania && claves.includes(f.clave))) {
            const pac = localPatients.find(p => p.id === f.idPaciente && p.idCompania === idCompania);
            locales.set(f.clave, { id: f.id, consecutivo: f.consecutivo, total: Number(f.total), estado: f.estado, receptorNombre: pac?.nombreCompleto ?? null });
          }
        }
      }

      res.json({
        ambiente,
        offset,
        limit,
        total: lista.total ?? null,
        items: lista.items.map(i => ({ ...i, local: locales.get(i.clave) ?? null }))
      });
    } catch (err: any) {
      responderErrorHacienda(res, err, "Comprobantes emitidos");
    }
  });

  // Estado de un comprobante en Hacienda (solo consulta: no cambia nada en el sistema).
  app.get("/api/hacienda/comprobantes/:clave", requireAuth, async (req, res) => {
    try {
      const clave = String(req.params.clave || "");
      if (!/^\d{50}$/.test(clave)) return res.status(400).json({ error: "La clave del comprobante debe tener 50 dígitos." });
      const prep = await prepararConsultaComprobantes(req, res);
      if (!prep) return;
      const { credenciales, endpoints } = prep;

      let consulta: EstadoHaciendaResultado;
      try {
        const token = await tokenParaConsulta(prep.idCompania, credenciales, endpoints);
        consulta = await consultarEstadoHacienda(endpoints, token, clave, (await parametrosFacturacion()).fetchTimeoutMs);
        if (consulta.httpStatus === 401 || consulta.httpStatus === 403) invalidarTokenHacienda(prep.idCompania, credenciales);
      } catch (err: any) {
        return res.status(502).json({ error: `No se pudo consultar a Hacienda en este momento (${err.message}). Intente de nuevo en unos minutos.`, ambiente: credenciales.ambiente });
      }
      if (consulta.estado === "error") {
        return res.status(502).json({ error: `No se pudo consultar a Hacienda en este momento${consulta.detalleMensaje ? ` (${consulta.detalleMensaje})` : ""}. Intente de nuevo en unos minutos.`, ambiente: credenciales.ambiente });
      }
      res.json({ clave, ambiente: credenciales.ambiente, estado: consulta.estado, detalleMensaje: consulta.detalleMensaje });
    } catch (err: any) {
      responderErrorHacienda(res, err, "Estado de comprobante");
    }
  });

  // 10.1 Facturas (Factura Electrónica / Tiquete Electrónico v4.4) — siempre acotadas a la empresa
  // de la sesión; se ignora cualquier idCompania que venga en el query/body para evitar que una
  // empresa lea o facture a nombre de otra.

  // Catálogos de Hacienda para los selectores del navegador (condición de venta, medios de pago,
  // códigos de descuento) y los parámetros que el formulario necesita para validar antes de enviar.
  app.get("/api/hacienda/catalogos", requireAuth, async (_req, res) => {
    try {
      const [catalogo, p] = await Promise.all([catalogosHacienda(), parametrosFacturacion()]);
      const de = (tipo: TipoCatalogo) => catalogo.filter(e => e.tipo === tipo).map(e => ({ codigo: e.codigo, descripcion: e.descripcion }));
      res.json({
        condicionesVenta: de("CONDICION_VENTA"),
        mediosPago: de("MEDIO_PAGO"),
        codigosDescuento: de("CODIGO_DESCUENTO"),
        tarifasIva: de("CODIGO_TARIFA_IVA"),
        // Unidades de medida; esServicio distingue las de servicio (hacienda_unidades_servicio) de las de bienes.
        unidadesMedida: catalogo.filter(e => e.tipo === "UNIDAD_MEDIDA").map(e => ({ codigo: e.codigo, descripcion: e.descripcion, esServicio: p.unidadesServicio.includes(e.codigo) })),
        unidadMedidaServicio: p.unidadServicio,
        unidadMedidaMercancia: p.unidadMercancia,
        codigoDescuentoDefecto: p.codigoDescuentoDefecto,
        toleranciaMedioPago: p.toleranciaMedioPago,
        mediosPagoMax: p.mediosPagoMax,
        condicionesExigenReceptor: p.condicionesExigenReceptor,
        tiposIdExigenActividadReceptor: p.tiposIdExigenActividadReceptor
      });
    } catch (err: any) {
      responderErrorHacienda(res, err, "Catálogos de Hacienda");
    }
  });

  app.get("/api/facturas", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      if (dbConnected && pool) {
        // Sin xml_firmado ni respuesta_hacienda: pesan varios KB por fila y la pantalla no los usa.
        const [rows] = await pool.query(
          // Receptor visible para el Contador (que no carga pacientes): SOLO nombre e identificación
          // (la copia guardada en el comprobante o, en los anteriores, la del paciente, con el JOIN
          // acotado a la misma empresa). Nada clínico.
          `SELECT f.id_factura, f.id_consulta, f.idCompania, f.idCita, f.idPaciente, f.clave, f.consecutivo, f.fechaEmision, f.ambiente, f.subtotal, f.totalIva, f.total,
                  f.estado, f.mensajeError, f.creadaEn, f.condicionVenta, f.tipoDocumento, f.idFacturaReferencia, f.idCaso, f.motivoAnulacion, f.medioPago, f.montoRecibido, f.plazoCredito,
                  f.receptor_tipo_id, f.receptor_numero, f.receptor_nombre, f.receptor_correo, f.receptor_actividad, f.receptor_es_tercero, f.correo_copia_paciente,
                  f.medios_pago, f.total_descuentos, f.hacienda_intentos, f.hacienda_consultas, f.hacienda_proximo_intento, f.hacienda_ultimo_intento, f.hacienda_error_detalle,
                  f.correo_enviado, f.correo_enviado_en, f.correo_error,
                  p.nombreCompleto AS receptorNombre, p.identificacion AS receptorIdentificacion, p.tipoIdentificacion AS receptorTipoIdentificacion, p.nombreCompleto AS pacienteNombre
             FROM facturas f LEFT JOIN pacientes p ON p.id_paciente = f.idPaciente AND p.idCompania = f.idCompania WHERE f.idCompania = ?`,
          [idCompania]
        );
        const facturas = (rows as any[]).map(row => normalizeRow(row, 'id_factura'));
        const lineasPorFactura = await fetchLineasPorFactura(facturas.map(f => f.id_factura));
        res.json(facturas.map(r => documentoParaCliente(r, lineasPorFactura.get(r.id_factura) || [])));
      } else {
        res.json(localFacturas.filter(f => f.idCompania === idCompania).map((f: any) => {
          const pac = localPatients.find(p => p.id === f.idPaciente && p.idCompania === idCompania);
          return documentoParaCliente({ ...f, receptorNombre: pac?.nombreCompleto ?? null, receptorIdentificacion: pac?.identificacion ?? null, receptorTipoIdentificacion: pac?.tipoIdentificacion ?? null, pacienteNombre: pac?.nombreCompleto ?? null });
        }));
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // --- Terceros a los que un paciente pide facturar (paciente_receptores_factura) ---

  async function pacienteDeEmpresa(idPaciente: number, idCompania: number): Promise<Patient | undefined> {
    if (!Number.isInteger(idPaciente)) return undefined;
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT * FROM pacientes WHERE id_paciente = ? AND idCompania = ?", [idPaciente, idCompania]);
      return (rows as any[]).map(row => normalizeRow(row, 'id_paciente'))[0];
    }
    return localPatients.find(p => p.id === idPaciente && p.idCompania === idCompania);
  }

  async function receptoresDePaciente(idCompania: number, idPaciente: number): Promise<LocalReceptorFactura[]> {
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT id, idCompania, idPaciente, tipoIdentificacion, numero, nombre, correo, telefono, codigoActividad, creadoEn FROM paciente_receptores_factura WHERE idCompania = ? AND idPaciente = ? ORDER BY nombre", [idCompania, idPaciente]);
      return (rows as any[]).map(r => ({ ...r, creadoEn: r.creadoEn instanceof Date ? r.creadoEn.toISOString() : String(r.creadoEn) }));
    }
    return localReceptoresFactura.filter(r => r.idCompania === idCompania && r.idPaciente === idPaciente);
  }

  /** Crea o actualiza (por número) un tercero del paciente. Devuelve el id. */
  async function guardarReceptorDePaciente(connection: any | null, idCompania: number, idPaciente: number, t: { tipoIdentificacion: string; numero: string; nombre: string; correo: string | null; telefono: string | null; codigoActividad: string | null }): Promise<number> {
    if (dbConnected && pool) {
      const db = connection || pool;
      const [result] = await db.query(
        `INSERT INTO paciente_receptores_factura (idCompania, idPaciente, tipoIdentificacion, numero, nombre, correo, telefono, codigoActividad, creadoEn)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id), tipoIdentificacion = VALUES(tipoIdentificacion), nombre = VALUES(nombre), correo = VALUES(correo), telefono = VALUES(telefono), codigoActividad = VALUES(codigoActividad)`,
        [idCompania, idPaciente, t.tipoIdentificacion, t.numero, t.nombre, t.correo, t.telefono, t.codigoActividad, new Date()]
      );
      return (result as any).insertId;
    }
    const existente = localReceptoresFactura.find(r => r.idCompania === idCompania && r.idPaciente === idPaciente && r.numero === t.numero);
    if (existente) { Object.assign(existente, t); return existente.id; }
    const id = Math.max(0, ...localReceptoresFactura.map(r => r.id)) + 1;
    localReceptoresFactura.push({ id, idCompania, idPaciente, ...t, creadoEn: new Date().toISOString() });
    return id;
  }

  app.get("/api/pacientes/:id/receptores-factura", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      const paciente = await pacienteDeEmpresa(parseInt(req.params.id), idCompania);
      if (!paciente) return res.status(404).json({ error: "Paciente no encontrado." });
      res.json(await receptoresDePaciente(idCompania, paciente.id));
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/pacientes/:id/receptores-factura", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      const paciente = await pacienteDeEmpresa(parseInt(req.params.id), idCompania);
      if (!paciente) return res.status(404).json({ error: "Paciente no encontrado." });
      const v = validarTercero(req.body, { paraGuardar: true });
      if ("error" in v) return res.status(400).json({ error: v.error });
      const id = await guardarReceptorDePaciente(null, idCompania, paciente.id, v.tercero);
      res.json((await receptoresDePaciente(idCompania, paciente.id)).find(r => r.id === id) ?? { id, ...v.tercero });
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.delete("/api/pacientes/:id/receptores-factura/:idReceptor", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      const idPaciente = parseInt(req.params.id);
      const idReceptor = parseInt(req.params.idReceptor);
      if (dbConnected && pool) {
        const [r] = await pool.query("DELETE FROM paciente_receptores_factura WHERE id = ? AND idCompania = ? AND idPaciente = ?", [idReceptor, idCompania, idPaciente]);
        if ((r as any).affectedRows === 0) return res.status(404).json({ error: "Tercero no encontrado." });
      } else {
        const antes = localReceptoresFactura.length;
        localReceptoresFactura = localReceptoresFactura.filter(r => !(r.id === idReceptor && r.idCompania === idCompania && r.idPaciente === idPaciente));
        if (localReceptoresFactura.length === antes) return res.status(404).json({ error: "Tercero no encontrado." });
      }
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  /**
   * Receptor del comprobante: el paciente (por omisión) o un tercero (nuevo o guardado). El paciente
   * sigue ligado al comprobante (idPaciente) por el expediente clínico; el receptor se copia.
   */
  async function resolverReceptor(entrada: any, paciente: Patient, idCompania: number): Promise<{ error: string } | { snapshot: ReceptorSnapshot; guardarTercero: TerceroParaGuardar | null; guardarActividadPaciente: string | null }> {
    if (!entrada || entrada.modo !== "TERCERO") {
      // Cliente como receptor: el código de actividad es el enviado (si es válido) o el guardado en el
      // cliente; si el enviado es nuevo se guarda en el cliente para la próxima vez.
      const snapshot = receptorDesdePaciente(paciente);
      const enviado = normalizarCodigoActividadReceptor(entrada?.codigoActividad);
      if (enviado) snapshot.codigoActividad = enviado;
      return {
        snapshot,
        guardarTercero: null,
        guardarActividadPaciente: enviado && enviado !== normalizarCodigoActividadReceptor(paciente.codigoActividad) ? enviado : null
      };
    }
    let datos: any = entrada;
    if (entrada.idReceptorGuardado != null && String(entrada.idReceptorGuardado) !== "") {
      const guardado = (await receptoresDePaciente(idCompania, paciente.id)).find(r => r.id === parseInt(entrada.idReceptorGuardado));
      if (!guardado) return { error: "El tercero guardado no existe para este paciente." };
      datos = guardado;
    }
    // Un tercero que se va a guardar (nuevo) necesita número aunque sea extranjero: se distinguen por él.
    const v = validarTercero(datos, { paraGuardar: entrada.guardar === true && entrada.idReceptorGuardado == null });
    if ("error" in v) return { error: v.error };
    const t = v.tercero;
    return {
      snapshot: { tipoIdentificacion: t.tipoIdentificacion, identificacion: t.numero || null, nombre: t.nombre, correo: t.correo, codigoActividad: t.codigoActividad, esTercero: true },
      guardarTercero: entrada.guardar === true && entrada.idReceptorGuardado == null ? t : null,
      guardarActividadPaciente: null
    };
  }
  type TerceroParaGuardar = { tipoIdentificacion: string; numero: string; nombre: string; correo: string | null; telefono: string | null; codigoActividad: string | null };

  app.post("/api/facturas", requireAuth, unaOperacionALaVez(candadoPorConsulta, async (req, res) => {
    try {
      const body = req.body || {};
      const idCompania = sessionOf(req).idCompania;
      const idCita = body.idCita != null ? parseInt(body.idCita) : null;
      const idConsulta = body.idConsulta != null ? parseInt(body.idConsulta) : null;
      const idPaciente = parseInt(body.idPaciente);
      const idCaso = body.idCaso != null && body.idCaso !== "" ? parseInt(body.idCaso) : null;
      const condicionVenta = String(body.condicionVenta || "01");
      const montoRecibidoBody = body.montoRecibido != null && String(body.montoRecibido).trim() !== '' ? parseFloat(body.montoRecibido) : null;
      const modoPrueba = body.modoPrueba === true;
      const lineasBody: Array<{ idServicio: number; cantidad: number; descuento?: number; montoSinIva?: number; montoConIva?: unknown; detalle?: string }> = Array.isArray(body.lineas) ? body.lineas : [];

      if (lineasBody.length === 0) {
        return res.status(400).json({ error: "Agregue al menos un servicio a facturar." });
      }
      const [p, catalogo] = await Promise.all([parametrosFacturacion(), catalogosHacienda()]);
      if (!codigoEnCatalogo(catalogo, "CONDICION_VENTA", condicionVenta)) {
        return res.status(400).json({ error: "Condición de venta inválida: no está en el catálogo de Hacienda." });
      }

      // La consulta y la cita deben ser de esta empresa (antes se aceptaba cualquier id del body).
      if (dbConnected && pool) {
        if (idConsulta != null) {
          const [c] = await pool.query("SELECT id_consulta FROM consultas WHERE id_consulta = ? AND idCompania = ?", [idConsulta, idCompania]);
          if ((c as any[]).length === 0) return res.status(404).json({ error: "Consulta no encontrada." });
        }
        if (idCita != null) {
          const [c] = await pool.query("SELECT id FROM citas WHERE id = ? AND idCompania = ?", [idCita, idCompania]);
          if ((c as any[]).length === 0) return res.status(404).json({ error: "Cita no encontrada." });
        }
      }

      // `facturas.id_consulta` es una columna heredada con un UNIQUE KEY (uq_facturas_consulta):
      // impide facturar dos veces la misma consulta. Chequeo aquí para un mensaje claro; el UNIQUE
      // queda como red de seguridad ante una carrera (capturado más abajo como ER_DUP_ENTRY).
      if (idConsulta != null) {
        if (dbConnected && pool) {
          const [yaFacturada] = await pool.query("SELECT id_factura FROM facturas WHERE id_consulta = ?", [idConsulta]);
          if ((yaFacturada as any[]).length > 0) {
            return res.status(409).json({ error: "Esta consulta ya fue facturada." });
          }
        } else if (localFacturas.some(f => f.idConsulta === idConsulta)) {
          return res.status(409).json({ error: "Esta consulta ya fue facturada." });
        }
      }

      const company = await fetchCompanyById(idCompania);
      // El paciente SIEMPRE de la empresa de la sesión (antes se cargaba por id sin acotar).
      const paciente = await pacienteDeEmpresa(idPaciente, idCompania);
      let serviciosDisponibles: Servicio[];
      if (dbConnected && pool) {
        const [servicioRows] = await pool.query("SELECT * FROM servicios WHERE idCompania = ?", [idCompania]);
        serviciosDisponibles = (servicioRows as any[]).map(row => normalizeRow(row, 'id_servicio'));
      } else {
        serviciosDisponibles = localServicios.filter(s => s.idCompania === idCompania);
      }

      if (!company) return res.status(404).json({ error: "Empresa no encontrada." });
      if (!paciente) return res.status(404).json({ error: "Paciente no encontrado." });

      // Caso legal opcional: debe ser de la empresa y del mismo cliente que se factura.
      // Un caso cerrado no admite comprobantes nuevos (las notas de crédito/débito no pasan por aquí).
      const errorCaso = await errorCasoDeCliente(idCaso, idCompania, idPaciente, "El caso está cerrado; reábralo para facturarlo.");
      if (errorCaso) return res.status(errorCaso.status).json({ error: errorCaso.error });

      // Receptor y tipo de comprobante: lo decide el servidor (Factura 01 con receptor identificado;
      // si no, Tiquete 04 sin <Receptor>). Nunca se confía en lo que diga el navegador.
      const receptorResuelto = await resolverReceptor(body.receptor, paciente, idCompania);
      if ("error" in receptorResuelto) return res.status(400).json({ error: receptorResuelto.error });
      const receptor = receptorResuelto.snapshot;
      const errLargo = errorLongitudReceptor(receptor);
      if (errLargo) return res.status(400).json({ error: errLargo });
      const decision = decidirTipoComprobante(receptor, condicionVenta, p.condicionesExigenReceptor);
      if (decision.error) return res.status(400).json({ error: decision.error });
      // Hacienda exige <CodigoActividadReceptor> a ciertos receptores (cédula jurídica) en una Factura.
      if (exigeActividadReceptor(receptor.tipoIdentificacion, decision.tipoDocumento, p.tiposIdExigenActividadReceptor) && !receptor.codigoActividad) {
        return res.status(400).json({
          error: receptor.tipoIdentificacion === "02"
            ? "El cliente con cédula jurídica requiere el código de actividad económica para facturar."
            : "El receptor requiere el código de actividad económica para facturar."
        });
      }
      const tipoDocumento = decision.tipoDocumento;
      const nombreComprobante = tipoDocumento === "04" ? "Tiquete" : "Factura";
      const correoCopiaPaciente = receptor.esTercero && body.copiaPaciente === true;

      // Plazo de crédito: el elegido en la factura o, si no viene, el de la empresa (Personalizar › Parámetros contables).
      const plazoCredito = condicionVenta === "02" ? Number(body.plazoCreditoDias ?? company.plazoCreditoClientesDias) : null;
      if (condicionVenta === "02" && !(Number.isInteger(plazoCredito) && (plazoCredito as number) > 0)) {
        return res.status(400).json({ error: "Indique un plazo de crédito en días (número entero mayor que cero)." });
      }

      const cert = await cargarCertificadoEmpresa(idCompania);
      const credenciales = await cargarCredencialesAtv(idCompania);
      // El ambiente sale de la configuración, no de las credenciales: en PRUEBAS_LOCAL puede no haber ATV.
      const ambienteEmpresa = await leerAmbienteHacienda(idCompania);

      // El modo prueba (por factura, o por ambiente de empresa PRUEBAS_LOCAL) nunca firma ni
      // envía nada a Hacienda — así que tampoco exige certificado ni credenciales ATV.
      const omitirEnvioHacienda = modoPrueba || ambienteEmpresa === "PRUEBAS_LOCAL";

      // La empresa de plataforma puede tener datos de demostración, pero nunca emite ante Hacienda
      // (un comprobante de prueba que no sale del servidor sí se permite).
      if (!omitirEnvioHacienda && esCompaniaPlataforma(idCompania)) {
        return res.status(403).json({ error: MENSAJE_PLATAFORMA_SIN_COMPROBANTES });
      }

      // Validaciones previas a la transmisión, ANTES de reservar un consecutivo. Todos los problemas de
      // configuración (la ubicación fiscal incluida) se devuelven juntos para corregirlos de una vez.
      const problemas: string[] = [];
      // Datos del emisor que un comprobante de prueba no bloquea pero conviene avisar (se devuelven como advertencias).
      let advertencias: string[] = [];
      if (!omitirEnvioHacienda) {
        const { certificadoVenceEn } = await estadoConfigEmision(idCompania);
        problemas.push(
          ...problemasEmisor(company),
          ...problemasTransmision({ tieneCertificado: !!cert, certificadoVenceEn, tieneCredencialesAtv: !!credenciales }, fechaCR())
        );
      } else {
        advertencias = problemasEmisor(company);
        // Un comprobante de prueba no se transmite, pero su XML igual lleva la ubicación fiscal del emisor.
        if (!company.provincia || !company.canton || !company.distrito || !company.otrasSenas) {
          problemas.push("Configure la ubicación fiscal de la empresa (provincia/cantón/distrito/señas) en Configuración de Empresa antes de facturar.");
        }
      }
      if (problemas.length > 0) return res.status(400).json({ error: problemas.join(" "), problemas });

      // Líneas: servicio de la empresa, CABYS, cantidad, existencias, descuento y <Detalle>.
      const codigoDescuento = String(body.codigoDescuento || p.codigoDescuentoDefecto);
      const naturalezaDescuento = body.naturalezaDescuento ? recortarDetalle(String(body.naturalezaDescuento), 80) : null;
      const lineasInput: Array<LineaFacturaInput & { idServicio: number; tipo: string }> = [];
      const cabysDeLineas: Array<{ codigoCabys: string; nombre: string }> = [];
      for (const l of lineasBody) {
        const servicio = serviciosDisponibles.find(s => s.id === parseInt(l.idServicio as any));
        if (!servicio) return res.status(400).json({ error: `Servicio ${l.idServicio} no encontrado.` });
        if (!servicio.codigoCabys) return res.status(400).json({ error: `El servicio "${servicio.nombre}" no tiene un código CABYS configurado — asígnelo en Configuración de Empresa antes de facturar.` });
        const esPrecioVariable = !!servicio.precioVariable;
        // Versión anterior del cliente (monto IVA incluido): se rechaza para no cobrar el IVA dos veces.
        if (l.montoConIva !== undefined) return res.status(400).json({ error: "El monto del precio variable ahora se digita sin IVA; recargue la página." });
        const traeMonto = l.montoSinIva != null && String(l.montoSinIva).trim() !== "";
        // El precio sale siempre del catálogo: solo un servicio de precio variable admite un monto del cliente.
        if (traeMonto && !esPrecioVariable) {
          return res.status(400).json({ error: `El servicio "${servicio.nombre}" no es de precio variable: su precio sale del catálogo.` });
        }
        // Sin cantidad (undefined) es 1; una cantidad explícita 0, null, negativa o no numérica se rechaza abajo.
        const cantidadEnviada: unknown = l.cantidad;
        const cantidad = esPrecioVariable || cantidadEnviada === undefined ? 1 : (typeof cantidadEnviada === "string" && cantidadEnviada.trim() === "" ? NaN : Number(cantidadEnviada));
        if (!Number.isFinite(cantidad) || cantidad <= 0) return res.status(400).json({ error: `La cantidad de "${servicio.nombre}" debe ser mayor a 0.` });
        if (servicio.tipo === 'ARTICULO' && (servicio.stock || 0) < cantidad) {
          return res.status(400).json({ error: `Existencias insuficientes de "${servicio.nombre}" (disponible: ${servicio.stock || 0}, solicitado: ${cantidad}).` });
        }
        const descuento = l.descuento != null && String(l.descuento).trim() !== "" ? Number(l.descuento) : 0;
        if (!Number.isFinite(descuento) || descuento < 0) return res.status(400).json({ error: `El descuento de "${servicio.nombre}" no es válido.` });
        const porcentajeIvaLinea = servicio.porcentajeIva != null ? servicio.porcentajeIva : company.ivaPorDefecto;
        let precioUnitario = servicio.precio;
        let nombreDetalle: string = servicio.nombre;
        let sufijoErrorDetalle = " Cambie el nombre del servicio en Configuración de Empresa.";
        if (esPrecioVariable) {
          // El monto digitado es la base (sin IVA): el IVA se suma encima en calcularLineas. No admite descuento.
          if (descuento > 0) return res.status(400).json({ error: `El servicio "${servicio.nombre}" es de precio variable y no admite descuento: digite directamente el monto sin IVA.` });
          const monto = Number(l.montoSinIva);
          if (!traeMonto || !Number.isFinite(monto) || monto <= 0) return res.status(400).json({ error: `Digite el monto sin IVA de "${servicio.nombre}"; debe ser mayor a 0.` });
          if (Math.abs(redondearHacienda(monto, 2) - monto) > 1e-9) return res.status(400).json({ error: `El monto de "${servicio.nombre}" admite máximo 2 decimales.` });
          precioUnitario = monto;
          const detallePropio = typeof l.detalle === "string" ? l.detalle.trim() : "";
          if (detallePropio) { nombreDetalle = detallePropio; sufijoErrorDetalle = ""; }
        } else {
          const bruto = cantidad * Number(servicio.precio);
          if (descuento > bruto + 1e-6) return res.status(400).json({ error: `El descuento de "${servicio.nombre}" no puede superar el monto de la línea (₡${bruto.toFixed(2)}).` });
        }
        const detalle = recortarDetalle(nombreDetalle, p.detalleMax);
        const errDetalle = errorDetalle(detalle, p.detalleMin, p.detalleMax);
        if (errDetalle) return res.status(400).json({ error: `${errDetalle}${sufijoErrorDetalle}` });
        // Unidad: la del servicio o, si no tiene, la de omisión según el CABYS (no el tipo del servicio);
        // debe existir en el catálogo y ser coherente con el tipo de CABYS.
        const unidadLinea = servicio.unidadMedida || unidadPorOmision(esMercanciaPorCabys(servicio.codigoCabys), p);
        const errUnidad = errorUnidadDeServicio(unidadLinea, servicio.codigoCabys, servicio.tipo, servicio.nombre, p, catalogo);
        if (errUnidad) return res.status(400).json({ error: `${errUnidad} Corríjala en Configuración de Empresa.` });
        cabysDeLineas.push({ codigoCabys: servicio.codigoCabys, nombre: servicio.nombre });
        lineasInput.push({
          codigoCabys: servicio.codigoCabys,
          detalle,
          unidadMedida: unidadLinea,
          cantidad,
          precioUnitario,
          porcentajeIva: porcentajeIvaLinea,
          montoDescuento: descuento > 0 ? descuento : 0,
          codigoDescuento: descuento > 0 ? codigoDescuento : null,
          naturalezaDescuento: descuento > 0 ? naturalezaDescuento : null,
          idServicio: servicio.id,
          tipo: servicio.tipo || 'SERVICIO'
        });
      }
      // Los CABYS deben existir en el catálogo de Hacienda: si no, Hacienda rechaza el comprobante
      // (-400). Se revisa ANTES de reservar el consecutivo. Sin respuesta de Hacienda se continúa.
      const errCabys = await errorCabysInexistente(cabysDeLineas, "Corríjalo en Configuración de Empresa (busque el CABYS por descripción) antes de facturar.");
      if (errCabys) return res.status(400).json({ error: errCabys });
      if (lineasInput.some(l => (l.montoDescuento || 0) > 0)) {
        if (!codigoEnCatalogo(catalogo, "CODIGO_DESCUENTO", codigoDescuento)) return res.status(400).json({ error: "Código de descuento inválido: no está en el catálogo de Hacienda." });
        if (codigoDescuento === "99" && !naturalezaDescuento) return res.status(400).json({ error: "Con el código de descuento «Otros» indique la naturaleza del descuento." });
      }

      const lineasCalculadas = calcularLineas(lineasInput).map((l, i) => ({ ...l, idServicio: lineasInput[i].idServicio, tipo: lineasInput[i].tipo }));
      const resumen = calcularResumen(lineasCalculadas);
      if (resumen.totalComprobante <= 0) return res.status(400).json({ error: "El total del comprobante debe ser mayor que cero." });

      // Medios de pago: varios (efectivo + tarjeta + SINPE…), su suma debe ser el total. Se omiten a crédito.
      let mediosPago: MedioPagoComprobante[] = [];
      if (condicionVenta !== "02") {
        const pedidos: MedioPagoComprobante[] = Array.isArray(body.mediosPago) && body.mediosPago.length > 0
          ? body.mediosPago.map((m: any) => ({ tipo: String(m?.tipo ?? ""), monto: Number(m?.monto), otros: m?.otros ? String(m.otros).slice(0, 100) : null }))
          : [{ tipo: String(body.medioPago || "01"), monto: resumen.totalComprobante }];
        const errMedios = validarMediosPago(pedidos, resumen.totalComprobante, { codigosValidos: codigosDe(catalogo, "MEDIO_PAGO"), tolerancia: p.toleranciaMedioPago, maximo: p.mediosPagoMax });
        if (errMedios) return res.status(400).json({ error: errMedios });
        mediosPago = cuadrarMediosPago(pedidos, resumen.totalComprobante);
      }
      // El vuelto solo tiene sentido si parte se pagó en efectivo.
      const montoRecibido = mediosPago.some(m => m.tipo === "01") ? montoRecibidoBody : null;

      // Igual que antes: sin credenciales ATV el comprobante simulado queda como PRUEBAS_LOCAL.
      const ambiente = credenciales?.ambiente ?? "PRUEBAS_LOCAL";
      const mensajeSimulada = modoPrueba && credenciales?.ambiente !== "PRUEBAS_LOCAL"
        ? "Modo prueba activado para este comprobante — no se envió a Hacienda."
        : "Ambiente de pruebas locales — no se envió a Hacienda.";
      // El intento sincrónico "reclama" la fila desde el INSERT: la cola no la toma mientras tanto.
      const procesandoHasta = omitirEnvioHacienda ? null : nuevaLease(p.cola.bloqueoSeg);

      // Numerar, firmar UNA vez y guardar, todo en la misma transacción: reserva de consecutivo (FOR
      // UPDATE), existencias, XML firmado, comprobante PENDIENTE, líneas y CxC. Si algo local falla
      // se revierte todo (incluido el consecutivo) y nada salió todavía hacia Hacienda.
      const armarYGuardar = async (connection: any | null): Promise<number> => {
        // Una sesión gratis canjeada con la tarjeta de fidelidad no se factura (antes de reservar el consecutivo).
        if (connection) await verificarCitaSinCanje(connection, idCompania, idCita);
        const consecutivo = await reservarConsecutivo(connection, idCompania, tipoDocumento);
        for (const l of lineasCalculadas) {
          if (l.tipo !== 'ARTICULO' || !l.idServicio) continue;
          if (connection) {
            const [servicioRows] = await connection.query("SELECT stock FROM servicios WHERE id_servicio = ? AND idCompania = ? FOR UPDATE", [l.idServicio, idCompania]);
            const stockActual = (servicioRows as any[])[0]?.stock || 0;
            if (stockActual < l.cantidad) {
              throw Object.assign(new Error(`Existencias insuficientes de "${l.detalle}" (disponible: ${stockActual}, solicitado: ${l.cantidad}).`), { status: 409 });
            }
            const stockResultante = stockActual - l.cantidad;
            await connection.query("UPDATE servicios SET stock = ? WHERE id_servicio = ?", [stockResultante, l.idServicio]);
            await connection.query(
              "INSERT INTO movimientos_inventario (idCompania, idServicio, tipo, cantidad, stockResultante, referencia, notas, creadoPor, creadoEn) VALUES (?, ?, 'VENTA', ?, ?, ?, ?, ?, ?)",
              [idCompania, l.idServicio, -l.cantidad, stockResultante, `${nombreComprobante} ${consecutivo}`, null, null, new Date().toISOString()]
            );
          } else {
            // Igual que en la BD: sin esto el modo memoria nunca descontaba existencias al facturar.
            const servicio = localServicios.find(s => s.id === l.idServicio);
            if (servicio) servicio.stock = (servicio.stock || 0) - l.cantidad;
          }
        }

        const fechaEmision = new Date();
        const clave = generarClaveNumerica(company.identificacion, consecutivo, fechaEmision);
        const xml = construirXmlComprobante(tipoDocumento, {
          clave, consecutivo, fechaEmision, emisor: emisorDe(company), receptor: receptorParaXml(receptor),
          condicionVenta, mediosPago, plazoCredito, lineas: lineasCalculadas, resumen, detalleMax: p.detalleMax
        });
        let xmlFirmado: string | null = null;
        if (!omitirEnvioHacienda) {
          try {
            xmlFirmado = await firmarComprobante(xml, cert!, p);
          } catch (err: any) {
            throw Object.assign(new Error(`No se pudo firmar el comprobante: ${err.message}`), { status: 400 });
          }
        }
        const fechaEmisionTexto = fechaEmisionCR(fechaEmision);
        const id = await insertarDocumento(connection, {
          idCompania, idCita, idConsulta, idPaciente, tipoDocumento, clave, consecutivo, fechaEmision: fechaEmisionTexto, ambiente,
          lineas: lineasCalculadas, resumen, estado: omitirEnvioHacienda ? "SIMULADA" : "PENDIENTE", mensajeError: omitirEnvioHacienda ? mensajeSimulada : null,
          condicionVenta, plazoCredito, mediosPago, montoRecibido, idFacturaReferencia: null, idCaso, motivoAnulacion: null, xmlFirmado,
          receptor, correoCopiaPaciente, notaEfecto: null, procesandoHasta
        });

        // Fidelidad: el sello se suma al facturar (Factura 01 / Tiquete 04), en la misma transacción. Se revierte
        // al anular. El paciente es el de la factura (siempre validado contra la empresa más arriba).
        if (connection && (tipoDocumento === "01" || tipoDocumento === "04")) {
          await fijarUsuarioAuditoria(connection, await nombreUsuarioSesion(sessionOf(req)));
          await registrarSellosPorFactura(connection, {
            idCompania, idFactura: id, idPaciente,
            lineas: lineasCalculadas.filter(l => l.idServicio != null).map(l => ({ idServicio: l.idServicio as number, cantidad: Number(l.cantidad) })),
            idUsuario: sessionOf(req).userId
          });
        }

        // CXC automática: toda venta a crédito genera una cuenta por cobrar por el total —
        // independiente de lo que resuelva Hacienda: la obligación de pago es un hecho de negocio.
        if (condicionVenta === "02") {
          const fechaEmisionSolo = fechaEmisionTexto.split("T")[0];
          const fechaVencimiento = sumarDiasCR(fechaEmisionSolo, plazoCredito as number);
          if (connection) {
            await connection.query(
              "INSERT INTO cuentas_cobrar (idCompania, idFactura, facturaConsecutivo, idPaciente, fechaEmision, fechaVencimiento, plazoDias, montoTotal, saldoPendiente, estado, creadaEn) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDIENTE', ?)",
              [idCompania, id, consecutivo, idPaciente, fechaEmisionSolo, fechaVencimiento, plazoCredito, resumen.totalComprobante, resumen.totalComprobante, new Date().toISOString()]
            );
          } else {
            localCuentasCobrar.push({
              id: Math.max(0, ...localCuentasCobrar.map(c => c.id), 0) + 1,
              idCompania, idFactura: id, facturaConsecutivo: consecutivo, idPaciente,
              fechaEmision: fechaEmisionSolo, fechaVencimiento, plazoDias: plazoCredito as number,
              montoTotal: resumen.totalComprobante, saldoPendiente: resumen.totalComprobante,
              estado: "PENDIENTE", creadaEn: new Date().toISOString()
            });
          }
        }
        if (receptorResuelto.guardarTercero) await guardarReceptorDePaciente(connection, idCompania, idPaciente, receptorResuelto.guardarTercero);
        // Código de actividad nuevo del cliente: queda guardado para la próxima factura.
        if (receptorResuelto.guardarActividadPaciente) {
          if (connection) {
            await connection.query("UPDATE pacientes SET codigoActividad = ? WHERE id_paciente = ? AND idCompania = ?", [receptorResuelto.guardarActividadPaciente, idPaciente, idCompania]);
          } else {
            const local = localPatients.find(x => x.id === idPaciente && x.idCompania === idCompania);
            if (local) local.codigoActividad = receptorResuelto.guardarActividadPaciente;
          }
        }
        return id;
      };

      let id: number;
      if (dbConnected && pool) {
        try {
          id = await enTransaccion(armarYGuardar);
        } catch (err: any) {
          // Fidelidad: una cita que fue sesión gratis no se factura (409, mensaje pensado para el usuario).
          if (err instanceof ErrorFidelidad) return res.status(err.status).json({ error: err.message });
          // Red de seguridad ante una carrera entre dos solicitudes para la misma consulta.
          if (err.code === "ER_DUP_ENTRY" && idConsulta != null) {
            return res.status(409).json({ error: "Esta consulta ya fue facturada." });
          }
          // Un monto o texto que no cabe en las columnas: enTransaccion ya hizo rollback (el consecutivo
          // reservado vuelve atrás). Mensaje claro, sin filtrar el SQL.
          if (["ER_WARN_DATA_OUT_OF_RANGE", "ER_DATA_OUT_OF_RANGE", "ER_DATA_TOO_LONG"].includes(err.code) || [1264, 1406, 1690].includes(err.errno)) {
            return res.status(400).json({ error: "Los montos superan lo que admite el comprobante." });
          }
          if (err.status) return res.status(err.status).json({ error: mensajeErrorPublico(err) });
          throw err;
        }
      } else {
        try {
          id = await armarYGuardar(null);
        } catch (err: any) {
          if (err.status) return res.status(err.status).json({ error: mensajeErrorPublico(err) });
          throw err;
        }
      }

      if (omitirEnvioHacienda) {
        const doc = await cargarFacturaPorId(id);
        const vista = documentoParaCliente(doc, await lineasDeFactura(doc));
        return res.json(advertencias.length > 0 ? { ...vista, advertencias } : vista);
      }
      // Ya está guardado (PENDIENTE, con su XML firmado): un intento de transmisión ahora mismo. Si
      // no se resuelve, la cola lo sigue en segundo plano.
      res.json(await transmitirYRecargar(id, procesandoHasta as Date));
    } catch (err: any) {
      console.error("[Hacienda] Error generando comprobante:", err?.message || err);
      if (err instanceof ParametroFaltanteError) return res.status(503).json({ error: mensajeErrorPublico(err) });
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  }));

  async function cargarFacturaPorId(id: number): Promise<any | undefined> {
    if (!Number.isInteger(id)) return undefined;
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT * FROM facturas WHERE id_factura = ?", [id]);
      return (rows as any[]).map(row => normalizeRow(row, 'id_factura'))[0];
    }
    return localFacturas.find(f => f.id === id);
  }

  async function lineasDeFactura(factura: any): Promise<any[]> {
    if (!factura) return [];
    if (dbConnected && pool) return (await fetchLineasPorFactura([factura.id])).get(factura.id) || [];
    return typeof factura.lineas === "string" ? JSON.parse(factura.lineas) : (factura.lineas || []);
  }

  // Empresa y paciente de un comprobante: el paciente SIEMPRE acotado a la empresa (antes se
  // cargaba por id sin acotar).
  async function cargarEmpresaYPaciente(idCompania: number, idPaciente: number): Promise<{ company?: Company; paciente?: Patient }> {
    return { company: await fetchCompanyById(idCompania), paciente: await pacienteDeEmpresa(idPaciente, idCompania) };
  }

  // Cuánto se acreditó ya de cada servicio en Notas de Crédito previas sobre esta factura. Las que
  // Hacienda nunca recibió (ERROR) o rechazó no acreditaron nada, así que no cuentan; las que están
  // en cola (PENDIENTE) sí, por prudencia (mientras tanto se bloquean otras notas, ver notaEnEnvioIncierto).
  // `db`: conexión de una transacción en curso (lecturas dentro del mismo bloqueo).
  async function cantidadesAcreditadas(idFactura: number, db?: any): Promise<Map<number, number>> {
    let notas: any[];
    if (dbConnected && pool) {
      const [rows] = await (db || pool).query("SELECT * FROM facturas WHERE idFacturaReferencia = ? AND tipoDocumento = '03' AND estado NOT IN ('ERROR', 'RECHAZADA')", [idFactura]);
      notas = (rows as any[]).map(row => normalizeRow(row, 'id_factura'));
    } else {
      notas = localFacturas.filter(f => f.idFacturaReferencia === idFactura && f.tipoDocumento === "03" && f.estado !== "ERROR" && f.estado !== "RECHAZADA");
    }
    const lineas = dbConnected && pool
      ? Array.from((await fetchLineasPorFactura(notas.map(n => n.id))).values()).flat()
      : notas.flatMap(n => (typeof n.lineas === "string" ? JSON.parse(n.lineas) : n.lineas));
    const acreditado = new Map<number, number>();
    for (const l of lineas) {
      if (l.idServicio == null) continue;
      acreditado.set(l.idServicio, (acreditado.get(l.idServicio) || 0) + Number(l.cantidad));
    }
    return acreditado;
  }

  // Notas (de Crédito o Débito) que referencian una factura.
  async function notasDeFactura(idFactura: number, db?: any): Promise<any[]> {
    if (dbConnected && pool) {
      const [rows] = await (db || pool).query("SELECT id_factura, consecutivo, tipoDocumento, estado, mensajeError, nota_efecto, efectos_aplicados FROM facturas WHERE idFacturaReferencia = ?", [idFactura]);
      return (rows as any[]).map(row => normalizeRow(row, 'id_factura'));
    }
    return localFacturas.filter(f => f.idFacturaReferencia === idFactura);
  }

  /** Nota que Hacienda recibió pero cuyos efectos locales todavía no se aplicaron. */
  const notaConEfectosPendientes = (n: any) => (n.estado === "ENVIADA" || n.estado === "ACEPTADA")
    && !!leerCampo(n, "nota_efecto", "notaEfecto") && !Number(leerCampo(n, "efectos_aplicados", "efectosAplicados") ?? 1);

  // Una Nota en cola (PENDIENTE) o con envío incierto puede terminar recibida por Hacienda: mientras
  // tanto no se emite otra ni se anula la factura.
  function notaEnEnvioIncierto(notas: any[]): any | undefined {
    return notas.find(n => n.estado === "PENDIENTE" || (n.estado === "ERROR" && String(n.mensajeError || "").startsWith(MARCA_ENVIO_INCIERTO)) || notaConEfectosPendientes(n));
  }

  function mensajeEnvioIncierto(nota: any): string {
    if (notaConEfectosPendientes(nota)) {
      return `La nota ${nota.consecutivo} de esta factura ya fue recibida por Hacienda y sus efectos (inventario, cuenta por cobrar) se están aplicando. Espere unos minutos antes de emitir otra nota o anular.`;
    }
    return nota.estado === "PENDIENTE"
      ? `La nota ${nota.consecutivo} de esta factura todavía está en cola de envío a Hacienda: espere a que se resuelva (o use «Consultar estado») antes de emitir otra nota o anular.`
      : `La nota ${nota.consecutivo} de esta factura tiene un envío incierto: use «Consultar estado» sobre ella antes de emitir otra nota o anular. Si Hacienda sí la recibió, emitir otra la duplicaría.`;
  }

  // Cert + credenciales reales para transmitir una Nota. Se valida ANTES de reservar el consecutivo
  // para no quemar numeración por un problema de configuración. La Nota va al mismo ambiente en que
  // se emitió la factura: una clave de SANDBOX no existe en PRODUCCIÓN, y Hacienda rechazaría la
  // Nota para siempre.
  async function exigirConfigHacienda(idCompania: number, ambienteFactura: string, company?: Company): Promise<{ cert: CertificadoEmpresa; credenciales: CredencialesAtv }> {
    // En pruebas locales no hay nada que transmitir: se avisa eso y no la falta de credenciales ATV.
    if (await leerAmbienteHacienda(idCompania) === "PRUEBAS_LOCAL") {
      throw Object.assign(new Error("La empresa está en ambiente de pruebas locales: no se puede transmitir una Nota sobre un comprobante que Hacienda aceptó."), { status: 400 });
    }
    const credenciales = await cargarCredencialesAtv(idCompania);
    const cert = await cargarCertificadoEmpresa(idCompania);
    const { certificadoVenceEn } = await estadoConfigEmision(idCompania);
    const problemas = [
      ...(company ? problemasEmisor(company) : []),
      ...problemasTransmision({ tieneCertificado: !!cert, certificadoVenceEn, tieneCredencialesAtv: !!credenciales }, fechaCR())
    ];
    if (problemas.length > 0) throw Object.assign(new Error(problemas.join(" ")), { status: 400 });
    if (credenciales!.ambiente === "PRUEBAS_LOCAL") {
      throw Object.assign(new Error("La empresa está en ambiente de pruebas locales: no se puede transmitir una Nota sobre un comprobante que Hacienda aceptó."), { status: 400 });
    }
    if (credenciales!.ambiente !== ambienteFactura) {
      throw Object.assign(new Error(`El comprobante se emitió en ${ambienteFactura} y la empresa está configurada en ${credenciales!.ambiente}: cualquier Nota sobre él tiene que ir al ambiente original.`), { status: 409 });
    }
    return { cert: cert!, credenciales: credenciales! };
  }

  // Registra un saldo a favor del cliente en el modo sin BD. Con BD lo registran los procedimientos
  // (sp_saldo_favor_crear, llamado por sp_cxc_anular_por_factura y sp_cxc_aplicar_credito_nota).
  async function crearSaldoFavor(
    _connection: null,
    d: { idCompania: number; idPaciente: number; origen: "ANULACION" | "NOTA_CREDITO"; idFacturaOrigen: number; idCuentaCobrarOrigen: number | null; monto: number; creadoPor?: string | null }
  ): Promise<number> {
    const creadoEn = new Date().toISOString();
    const monto = redondearMonto(d.monto);
    const id = Math.max(0, ...localSaldosFavor.map(s => s.id)) + 1;
    localSaldosFavor.push({
      id, idCompania: d.idCompania, idPaciente: d.idPaciente, origen: d.origen, idFacturaOrigen: d.idFacturaOrigen,
      idCuentaCobrarOrigen: d.idCuentaCobrarOrigen, monto, saldoDisponible: monto, estado: "DISPONIBLE", creadoEn, creadoPor: d.creadoPor ?? null
    });
    return id;
  }

  // Efectos locales de anular: reponer existencias, anular la CxC (y dejar sus abonos como saldo a favor), marcar la factura y
  // soltar su consulta para que se pueda volver a facturar bien (id_consulta es UNIQUE: mientras la
  // factura anulada la conservara, esa consulta quedaba imposible de facturar de nuevo).
  //
  // El cambio a ANULADA es condicional (`estado <> 'ANULADA'`) y va primero: si otra anulación de la
  // misma factura ya entró, esta no repone existencias por segunda vez.
  async function aplicarAnulacion(connection: any | null, factura: any, lineasARestituir: any[], motivo: string, usuario: string = USUARIO_SISTEMA, idUsuario: number | null = null): Promise<void> {
    const yaAnulada = () => Object.assign(new Error("Esta factura ya fue anulada."), { status: 409 });
    if (connection) {
      await fijarUsuarioAuditoria(connection, usuario);
      const [resultado] = await connection.query(
        "UPDATE facturas SET estado = 'ANULADA', motivoAnulacion = ?, id_consulta = NULL WHERE id_factura = ? AND estado <> 'ANULADA'",
        [motivo, factura.id]
      );
      if ((resultado as any).affectedRows === 0) throw yaAnulada();
      // La cuenta por cobrar (pendiente o ya pagada) pasa a ANULADA con saldo 0. Los abonos siguen
      // registrados —el dinero sí entró—, pero ya no tienen factura que cubrir: su suma queda como saldo
      // a favor del cliente. Lo hace sp_cxc_anular_por_factura dentro de esta misma transacción.
      await llamarProcedimiento(connection, "sp_cxc_anular_por_factura", [factura.idCompania, factura.id, usuario]);
      // Fidelidad: los sellos de la factura se revierten en esta misma transacción (cubre la anulación directa y la
      // Nota de Crédito de anulación total, que llega aquí por aplicarEfectosNota). Idempotente.
      await revertirSellosPorFactura(connection, { idCompania: factura.idCompania, idFactura: factura.id, idUsuario, motivo: "Factura anulada." });
    } else {
      const original = localFacturas.find(f => f.id === factura.id);
      if (original?.estado === "ANULADA") throw yaAnulada();
      if (original) {
        original.estado = "ANULADA";
        original.motivoAnulacion = motivo;
        original.idConsulta = null;
      }
      const cxc = localCuentasCobrar.find(c => c.idFactura === factura.id && c.estado !== "ANULADA");
      if (cxc) {
        cxc.estado = "ANULADA";
        cxc.saldoPendiente = 0;
        const cobrado = saldoFavorPorAnulacion(localCxcPagos.filter(p => p.idCuentaCobrar === cxc.id));
        if (cobrado > 0) {
          await crearSaldoFavor(null, { idCompania: factura.idCompania, idPaciente: cxc.idPaciente, origen: "ANULACION", idFacturaOrigen: factura.id, idCuentaCobrarOrigen: cxc.id, monto: cobrado });
        }
      }
    }
    await moverStockPorNota(connection, factura.idCompania, lineasARestituir, 1, `Anulación ${factura.tipoDocumento === "04" ? "tiquete" : "factura"} ${factura.consecutivo}`, motivo);
  }

  // Una pestaña abierta antes de quitar la casilla "Modo prueba" de las Notas todavía la muestra; si
  // se ignorara en silencio, quien la marcó transmitiría una Nota real creyendo que era de prueba.
  const MENSAJE_SIN_MODO_PRUEBA = "Las Notas de Crédito y Débito ya no tienen modo prueba: siempre se transmiten a Hacienda. Recargue la página e intente de nuevo.";

  const AVISO_EFECTOS_NO_APLICADOS ="Hacienda sí recibió esta nota, pero al emitirla se dio por fallida y su efecto en inventario y cuenta por cobrar no se aplicó: ajústelo a mano.";

  const esTipoNota = (tipo: any) => tipo === "02" || tipo === "03";

  // Qué estado y mensaje le corresponden a un comprobante según lo que Hacienda respondió al
  // consultarlo. Lo comparten POST /api/facturas/:id/estado y /anular (que consulta antes de anular
  // una factura en ERROR), para que los dos lleguen siempre a la misma conclusión.
  function estadoTrasConsulta(factura: any, consulta: EstadoHaciendaResultado): { estado: string; mensajeError: string | null } {
    let estado: string = factura.estado;
    let mensajeError: string | null = factura.mensajeError ?? null;
    const sinResolver = factura.estado === "ERROR" || factura.estado === "PENDIENTE";
    // Notas del modelo nuevo (con nota_efecto): sus efectos los aplica aplicarEfectosNota al quedar
    // recibidas, así que el aviso de "ajústelo a mano" solo aplica a las anteriores.
    const notaDeModeloViejo = esTipoNota(factura.tipoDocumento) && !leerCampo(factura, "nota_efecto", "notaEfecto");
    if (consulta.estado === "aceptado") {
      estado = "ACEPTADA";
      mensajeError = null;
    } else if (consulta.estado === "rechazado") {
      estado = "RECHAZADA";
      mensajeError = consulta.detalleMensaje || "Hacienda rechazó el comprobante.";
    } else if ((consulta.estado === "recibido" || consulta.estado === "procesando") && sinResolver) {
      // Sí le llegó, aunque el envío se reportó como fallido (o seguía en cola).
      estado = "ENVIADA";
      mensajeError = null;
    } else if (consulta.estado === "no_encontrado" && factura.estado === "PENDIENTE") {
      mensajeError = "Todavía no ha llegado a Hacienda: sigue en cola de envío y se transmitirá automáticamente.";
    } else if (consulta.estado === "no_encontrado" && factura.estado === "ERROR") {
      mensajeError = !esTipoNota(factura.tipoDocumento)
        ? "Hacienda no tiene registro de este comprobante: nunca le llegó. Anúlelo (no requiere Nota de Crédito) y vuelva a facturar, o use «Reintentar envío»."
        : "Hacienda no tiene registro de esta nota: nunca le llegó, y por eso no se aplicó. Vuelva a emitirla o use «Reintentar envío».";
    }
    // Una Nota vieja que se dio por fallida al emitirla nunca aplicó sus efectos. Si Hacienda sí la
    // tiene, se avisa — y el aviso se conserva en las consultas siguientes.
    if (notaDeModeloViejo && (estado === "ACEPTADA" || estado === "ENVIADA")
        && (factura.estado === "ERROR" || factura.mensajeError === AVISO_EFECTOS_NO_APLICADOS)) {
      mensajeError = AVISO_EFECTOS_NO_APLICADOS;
    }
    // El saldo a favor anotado al emitir una Nota de Crédito sigue siendo cierto cuando Hacienda la acepta.
    if (estado === "ACEPTADA" && mensajeError === null && String(factura.mensajeError || "").startsWith(MARCA_SALDO_A_FAVOR)) {
      mensajeError = factura.mensajeError;
    }
    // Una Nota ENVIADA ya aplicó sus efectos. Si Hacienda la rechaza después, esos efectos quedaron
    // sin comprobante que los respalde: se avisa.
    if (esTipoNota(factura.tipoDocumento) && factura.estado === "ENVIADA" && estado === "RECHAZADA" && Number(leerCampo(factura, "efectos_aplicados", "efectosAplicados") ?? 1)) {
      mensajeError = `${mensajeError} — Al emitirla ya se habían aplicado sus efectos (inventario, cuenta por cobrar${factura.tipoDocumento === "03" ? " y, si era de anulación, la anulación de la factura" : ""}): reviértalos a mano.`;
    }
    // ANULADA se conserva: la anulación ya ocurrió y Hacienda solo informa del comprobante original.
    if (factura.estado === "ANULADA") {
      estado = "ANULADA";
      mensajeError = factura.mensajeError ?? null;
    }
    return { estado, mensajeError };
  }

  /**
   * Guarda lo que se supo al consultar a Hacienda fuera de la cola («Consultar estado», anular).
   * Quien llama debe tener el reclamo (`lease`, ver reclamarDocumento): la escritura solo se aplica
   * si lo sigue teniendo, así nunca pisa lo que la cola escribió en paralelo. Libera el reclamo.
   */
  async function guardarEstadoConsultado(id: number, estado: string, mensajeError: string | null, respuestaXmlBase64: string | null, estadoHacienda: EstadoHaciendaResultado["estado"] | undefined, lease: Date, liberar = true): Promise<boolean> {
    // Si Hacienda lo tiene, la cola solo debe consultarlo; si confirmó que no lo tiene, se puede reenviar.
    const postRealizado = estadoHacienda === "no_encontrado" ? false
      : estadoHacienda && estadoHacienda !== "error" ? true : undefined;
    return guardarCambiosEnvio(id, { estado, mensajeError, respuestaHacienda: respuestaXmlBase64, postRealizado, liberar, ...(estado === "ACEPTADA" || estado === "RECHAZADA" ? { proximoIntento: null } : {}) }, lease);
  }

  const MENSAJE_EN_PROCESO = "El sistema está transmitiendo o consultando este comprobante en este momento. Intente de nuevo en unos segundos.";

  // Anula una Factura o Tiquete Electrónico. Son tres efectos independientes (mismo criterio que el
  // POS): reponer existencias y anular la CxC pendiente siempre, y emitir la Nota de Crédito
  // (código '01') SOLO si Hacienda ACEPTÓ el comprobante. Una NC sobre algo que Hacienda nunca
  // aceptó (SIMULADA, RECHAZADA, ERROR) la haría rechazar también.
  app.post("/api/facturas/:id/anular", requireAuth, unaOperacionALaVez(candadoPorFactura, async (req, res) => {
    let leaseAnulacion: Date | null = null;
    try {
      const id = parseInt(req.params.id);
      const session = sessionOf(req);
      // El POS exige autorización de administrador para anular: es irreversible ante Hacienda.
      if (session.rol !== "Administrador" && !isSaasAdmin(session)) {
        return res.status(403).json({ error: "Solo un usuario Administrador puede anular facturas." });
      }
      // Los efectos en cuentas por cobrar viven en procedimientos almacenados: sin ellos no se anula.
      if (dbConnected && pool && !(await exigirProcedimientos(res))) return;
      const motivo = String(req.body.motivo || "").trim().slice(0, RAZON_MAX);
      if (!motivo) {
        return res.status(400).json({ error: "Indique el motivo de la anulación." });
      }

      const factura = await cargarFacturaPorId(id);
      if (!factura) return res.status(404).json({ error: "Factura no encontrada." });
      if (!canAccessCompany(session, factura.idCompania)) {
        return res.status(403).json({ error: "No autorizado." });
      }
      // Anular emite una Nota de Crédito ante Hacienda: la empresa de plataforma no emite comprobantes.
      if (esCompaniaPlataforma(factura.idCompania)) {
        return res.status(403).json({ error: MENSAJE_PLATAFORMA_SIN_COMPROBANTES });
      }
      if (factura.tipoDocumento && factura.tipoDocumento !== "01" && factura.tipoDocumento !== "04") {
        return res.status(400).json({ error: "Solo se pueden anular Facturas y Tiquetes Electrónicos (no Notas de Crédito/Débito)." });
      }
      if (factura.estado === "ANULADA") {
        return res.status(400).json({ error: "Esta factura ya fue anulada." });
      }
      // ENVIADA/PENDIENTE: Hacienda lo está procesando o está en cola de envío. Anularlo sin NC
      // dejaría viva ante Hacienda una factura que luego acepte; emitir NC sobre algo no aceptado
      // la haría rechazar.
      if (factura.estado === "ENVIADA" || factura.estado === "PENDIENTE") {
        return res.status(409).json({ error: factura.estado === "PENDIENTE"
          ? "Este comprobante está en cola de envío a Hacienda. Espere a que se resuelva (o use «Consultar estado») y anúlelo cuando quede aceptado o rechazado."
          : "Hacienda todavía está procesando esta factura. Use «Consultar estado» y anúlela cuando quede aceptada o rechazada." });
      }

      const idCompania = factura.idCompania;
      const credenciales = await cargarCredencialesAtv(idCompania);
      const ambienteActual = credenciales?.ambiente ?? "PRUEBAS_LOCAL";

      // Ambiente: las claves de SANDBOX y de PRODUCCIÓN viven en sistemas distintos de Hacienda.
      const esPruebaDeSandbox = factura.ambiente === "SANDBOX" && ambienteActual !== "SANDBOX";
      if (factura.ambiente === "PRODUCCION" && ambienteActual !== "PRODUCCION" && (factura.estado === "ACEPTADA" || factura.estado === "ERROR")) {
        return res.status(409).json({ error: `Esta factura se emitió en PRODUCCIÓN y la empresa está configurada en ${ambienteActual}. Vuelva a configurar el ambiente de Producción para anularla ante Hacienda.` });
      }

      const notas = await notasDeFactura(factura.id);
      const incierta = notaEnEnvioIncierto(notas);
      if (incierta) return res.status(409).json({ error: mensajeEnvioIncierto(incierta) });
      // Una Nota de Débito vigente es otro comprobante ante Hacienda: anular la factura no la anula,
      // pero sí anularía la cuenta por cobrar que incluye su monto.
      const debitosVigentes = notas.filter(n => n.tipoDocumento === "02" && (n.estado === "ACEPTADA" || n.estado === "ENVIADA"));
      if (debitosVigentes.length > 0 && !esPruebaDeSandbox) {
        return res.status(409).json({ error: `Esta factura tiene Notas de Débito vigentes ante Hacienda (${debitosVigentes.map(n => n.consecutivo).join(", ")}). Anularla las dejaría válidas mientras el sistema anula la cuenta por cobrar, y el sistema todavía no emite Notas de Crédito sobre Notas de Débito. Corrija la factura con Notas de Crédito parciales.` });
      }

      // ERROR puede ser "nunca le llegó a Hacienda" o "sí le llegó y se cortó la respuesta". Antes de
      // anularla sin Nota de Crédito se le pregunta.
      if (factura.estado === "ERROR" && credenciales && credenciales.ambiente === factura.ambiente) {
        // Se reclama el comprobante (la cola puede estar consultándolo) y el reclamo se conserva
        // hasta terminar la anulación: así la cola no lo toca entre la consulta y la anulación.
        leaseAnulacion = await reclamarDocumento(factura.id, "ERROR");
        if (!leaseAnulacion) return res.status(409).json({ error: MENSAJE_EN_PROCESO });
        let consulta;
        try {
          const endpoints = await endpointsHaciendaPara(credenciales.ambiente);
          const token = await tokenParaConsulta(idCompania, credenciales, endpoints);
          consulta = await consultarEstadoHacienda(endpoints, token, factura.clave, (await parametrosFacturacion()).fetchTimeoutMs);
          if (consulta.httpStatus === 401 || consulta.httpStatus === 403) invalidarTokenHacienda(idCompania, credenciales);
        } catch (err: any) {
          return res.status(503).json({ error: `No se pudo confirmar con Hacienda si recibió esta factura (${err.message}). Intente de nuevo en unos minutos.` });
        }
        if (consulta.estado === "error") {
          return res.status(503).json({ error: `No se pudo confirmar con Hacienda si recibió esta factura${consulta.detalleMensaje ? ` (${consulta.detalleMensaje})` : ""}. Intente de nuevo en unos minutos.` });
        }
        const sincronizado = estadoTrasConsulta(factura, consulta);
        if (!(await guardarEstadoConsultado(factura.id, sincronizado.estado, sincronizado.mensajeError, consulta.respuestaXmlBase64, consulta.estado, leaseAnulacion, false))) {
          return res.status(409).json({ error: MENSAJE_EN_PROCESO });
        }
        if (sincronizado.estado !== "ERROR") await trasCambioDeEstado(factura.id, "ERROR", sincronizado.estado);
        factura.estado = sincronizado.estado;
        factura.mensajeError = sincronizado.mensajeError;
        if (factura.estado === "ENVIADA") {
          return res.status(409).json({ error: "Hacienda sí recibió esta factura y todavía la está procesando. Use «Consultar estado» y anúlela cuando quede aceptada o rechazada." });
        }
      }

      const { company, paciente } = await cargarEmpresaYPaciente(idCompania, factura.idPaciente);
      if (!company) return res.status(404).json({ error: "Empresa no encontrada." });
      if (!paciente) return res.status(404).json({ error: "Paciente no encontrado." });

      // Lo que falta por acreditar de cada línea. Si ya hubo Notas de Crédito parciales, la de
      // anulación cubre solo el resto.
      const lineasOriginales = await lineasDeFactura(factura);
      const pendientePorServicio = factura.estado === "ACEPTADA" ? await cantidadesAcreditadas(factura.id) : new Map<number, number>();
      const lineasPorAcreditar: any[] = [];
      for (const l of lineasOriginales) {
        const yaAcreditada = l.idServicio != null ? Math.min(Number(l.cantidad), pendientePorServicio.get(l.idServicio) || 0) : 0;
        if (l.idServicio != null) pendientePorServicio.set(l.idServicio, (pendientePorServicio.get(l.idServicio) || 0) - yaAcreditada);
        const cantidad = Math.round((Number(l.cantidad) - yaAcreditada) * 1000) / 1000;
        if (cantidad > 0) lineasPorAcreditar.push(lineaParaNota(l, cantidad));
      }

      const facturaAnulada = { ...documentoParaCliente(factura, lineasOriginales), estado: "ANULADA", motivoAnulacion: motivo, idConsulta: null };
      const emiteNotaCredito = factura.estado === "ACEPTADA" && !esPruebaDeSandbox && lineasPorAcreditar.length > 0;

      if (!emiteNotaCredito) {
        // Sin Nota de Crédito: el comprobante nunca fue válido ante Hacienda (o sus Notas de Crédito
        // parciales ya lo acreditaron completo). Solo los efectos locales.
        if (dbConnected && pool) {
          const usuarioAnula = await nombreUsuarioSesion(session);
          const connection = await pool.getConnection();
          try {
            await connection.beginTransaction();
            await aplicarAnulacion(connection, factura, lineasPorAcreditar, motivo, usuarioAnula, session.userId);
            await connection.commit();
          } catch (err) {
            await connection.rollback();
            throw err;
          } finally {
            connection.release();
          }
        } else {
          await aplicarAnulacion(null, factura, lineasPorAcreditar, motivo);
        }
        return res.json({ factura: facturaAnulada, notaCredito: null });
      }

      const p = await parametrosFacturacion();
      const { cert, credenciales: credencialesReales } = await exigirConfigHacienda(idCompania, factura.ambiente, company);
      const lineasNc = calcularLineas(lineasPorAcreditar).map((l, i) => ({ ...l, idServicio: lineasPorAcreditar[i].idServicio, tipo: lineasPorAcreditar[i].tipo }));
      const resumen = calcularResumen(lineasNc);

      // La anulación (inventario, CxC, factura ANULADA) se aplica cuando Hacienda recibe la Nota:
      // en esta misma solicitud o, si queda en cola, cuando la cola la confirme (aplicarEfectosNota).
      const notaCredito = await emitirNota({
        tipoDocumento: "03", factura, company, paciente, lineas: lineasNc, resumen, motivo, codigoReferencia: "01", notaEfecto: "ANULACION",
        medioPago: factura.medioPago || "01", cert, credenciales: credencialesReales, p
      });
      const r = resultadoNota(notaCredito);
      if (r === "FALLIDA") {
        return res.status(502).json({ error: mensajeNotaNoTransmitida("Nota de Crédito de anulación", notaCredito, "El comprobante NO fue anulado"), notaCredito });
      }
      if (r === "EN_COLA") {
        return res.json({ factura: documentoParaCliente(factura, lineasOriginales), notaCredito, aviso: avisoNotaEnCola("Nota de Crédito de anulación", notaCredito, "El comprobante se anulará") });
      }
      res.json({ factura: facturaAnulada, notaCredito });
    } catch (err: any) {
      console.error("[Hacienda] Error anulando factura:", err?.message || err);
      res.status(err.status || (err instanceof ParametroFaltanteError ? 503 : 500)).json({ error: mensajeErrorPublico(err) });
    } finally {
      if (leaseAnulacion) await guardarCambiosEnvio(parseInt(req.params.id), { liberar: true }, leaseAnulacion).catch(() => {});
    }
  }));

  /** Línea de una Nota a partir de una línea original, con el descuento prorrateado a la cantidad. */
  function lineaParaNota(original: any, cantidad: number): LineaFacturaInput & { idServicio: number | null; tipo: string } {
    const cantidadOriginal = Number(original.cantidad) || cantidad;
    const descuentoOriginal = Number(original.montoDescuento) || 0;
    const descuento = descuentoOriginal > 0 ? Math.round(descuentoOriginal * (cantidad / cantidadOriginal) * 100000) / 100000 : 0;
    return {
      codigoCabys: original.codigoCabys, detalle: original.detalle, unidadMedida: original.unidadMedida, cantidad,
      precioUnitario: Number(original.precioUnitario), porcentajeIva: Number(original.porcentajeIva),
      montoDescuento: descuento, codigoDescuento: descuento > 0 ? original.codigoDescuento ?? null : null,
      naturalezaDescuento: descuento > 0 ? original.naturalezaDescuento ?? null : null,
      idServicio: original.idServicio ?? null, tipo: original.tipo
    };
  }

  /** OK = Hacienda la recibió (efectos aplicados); EN_COLA = se sigue intentando; FALLIDA = rechazada o error. */
  function resultadoNota(nota: any): "OK" | "EN_COLA" | "FALLIDA" {
    if (nota?.estado === "ENVIADA" || nota?.estado === "ACEPTADA") return "OK";
    if (nota?.estado === "PENDIENTE" || (nota?.estado === "ERROR" && String(nota.mensajeError || "").startsWith(MARCA_ENVIO_INCIERTO))) return "EN_COLA";
    return "FALLIDA";
  }

  function avisoNotaEnCola(nombre: string, nota: any, consecuencia: string): string {
    return `La ${nombre} ${nota.consecutivo} quedó guardada y en cola de envío a Hacienda (${nota.mensajeError || "sin respuesta todavía"}). ${consecuencia} y se aplicarán sus efectos en inventario y cuenta por cobrar en cuanto Hacienda la reciba; no la vuelva a emitir.`;
  }

  function mensajeNotaNoTransmitida(nombre: string, nota: any, consecuencia: string): string {
    const motivo = nota.estado === "RECHAZADA" ? `Hacienda rechazó la ${nombre}` : `Hacienda no recibió la ${nombre}`;
    return `${motivo}: ${nota.mensajeError || "sin detalle"}. ${consecuencia}: no se tocó el inventario ni la cuenta por cobrar. Corrija el problema y use «Reintentar con clave nueva» sobre la nota, o emita otra.`;
  }

  // Carga el comprobante original + empresa + paciente + líneas ya guardadas — validación y datos
  // compartidos entre /nota-credito y /nota-debito (ambos ajustan, total o parcial, una Factura o
  // Tiquete Electrónico ya emitido; a diferencia de /anular, ninguno cambia su estado).
  async function cargarFacturaParaAjuste(req: any, res: any): Promise<{ factura: any; company: Company; paciente: Patient; lineasOriginales: any[] } | null> {
    const factura = await cargarFacturaPorId(parseInt(req.params.id));
    if (!factura) { res.status(404).json({ error: "Factura no encontrada." }); return null; }
    if (!canAccessCompany(sessionOf(req), factura.idCompania)) { res.status(403).json({ error: "No autorizado." }); return null; }
    // Las Notas siempre se transmiten a Hacienda: la empresa de plataforma no emite comprobantes.
    if (esCompaniaPlataforma(factura.idCompania)) { res.status(403).json({ error: MENSAJE_PLATAFORMA_SIN_COMPROBANTES }); return null; }
    if (factura.tipoDocumento !== "01" && factura.tipoDocumento !== "04") { res.status(400).json({ error: "Solo se pueden ajustar Facturas y Tiquetes Electrónicos (no otras Notas de Crédito/Débito)." }); return null; }
    // Solo ACEPTADA: una Nota referencia el comprobante por su clave, y si Hacienda todavía no lo
    // aceptó —o termina rechazándolo— rechaza también la Nota.
    if (factura.estado !== "ACEPTADA") {
      res.status(400).json({ error: factura.estado === "ENVIADA" || factura.estado === "PENDIENTE"
        ? "Hacienda todavía no resuelve este comprobante. Use «Consultar estado» y emita la Nota cuando quede aceptado."
        : "Solo se pueden ajustar comprobantes que Hacienda aceptó." });
      return null;
    }
    const incierta = notaEnEnvioIncierto(await notasDeFactura(factura.id));
    if (incierta) { res.status(409).json({ error: mensajeEnvioIncierto(incierta) }); return null; }

    const { company, paciente } = await cargarEmpresaYPaciente(factura.idCompania, factura.idPaciente);
    if (!company) { res.status(404).json({ error: "Empresa no encontrada." }); return null; }
    if (!paciente) { res.status(404).json({ error: "Paciente no encontrado." }); return null; }

    return { factura, company, paciente, lineasOriginales: await lineasDeFactura(factura) };
  }

  /**
   * Numera, firma y guarda una Nota de Crédito ('03') o Débito ('02') como PENDIENTE en una sola
   * transacción, y la transmite una vez. Siempre se transmite de verdad (sin "modo prueba").
   *
   * Sus efectos locales (inventario, CxC, anular la factura) se aplican SOLO cuando Hacienda la
   * recibe (ENVIADA/ACEPTADA), una sola vez (efectos_aplicados), en esta solicitud o desde la cola.
   * Si Hacienda la rechaza, nada cambia y se puede reintentar con clave nueva.
   *
   * El receptor de la Nota es SIEMPRE la copia guardada en el comprobante original (si se facturó
   * a un tercero, la Nota también va a ese tercero); <TipoDocIR> es el tipo del original (01 o 04).
   */
  async function emitirNota(params: {
    tipoDocumento: "02" | "03";
    factura: any;
    company: Company;
    paciente: Patient;
    lineas: any[];
    resumen: ResumenCalculado;
    motivo: string;
    codigoReferencia: "01" | "02";
    notaEfecto: "ANULACION" | "CREDITO" | "DEBITO";
    medioPago: string;
    cert: CertificadoEmpresa;
    credenciales: CredencialesAtv;
    p: ParametrosFacturacion;
  }): Promise<any> {
    const { tipoDocumento, factura, company, paciente, lineas, resumen, motivo, codigoReferencia, notaEfecto, medioPago, cert, credenciales, p } = params;
    const receptor = receptorDeOriginal(factura, paciente);
    const condicionVenta = factura.condicionVenta || "01";
    const plazoCredito = condicionVenta === "02" ? factura.plazoCredito ?? null : null;
    const mediosPago: MedioPagoComprobante[] = condicionVenta === "02" ? [] : [{ tipo: medioPago, monto: resumen.totalComprobante }];
    const procesandoHasta = nuevaLease(p.cola.bloqueoSeg);

    const armar = async (connection: any | null): Promise<number> => {
      if (connection) {
        // El comprobante original se bloquea mientras se emite la Nota: dos Notas (o una Nota y un
        // reintento con clave nueva) sobre el mismo original quedan en serie, y se revisa de nuevo
        // que no haya otra en cola o con efectos pendientes.
        const [orig] = await connection.query("SELECT estado FROM facturas WHERE id_factura = ? FOR UPDATE", [factura.id]);
        if ((orig as any[])[0]?.estado !== "ACEPTADA") throw Object.assign(new Error("El comprobante original cambió de estado mientras tanto; recargue la página."), { status: 409 });
        const incierta = notaEnEnvioIncierto(await notasDeFactura(factura.id, connection));
        if (incierta) throw Object.assign(new Error(mensajeEnvioIncierto(incierta)), { status: 409 });
      }
      const consecutivo = await reservarConsecutivo(connection, factura.idCompania, tipoDocumento);
      const fechaEmision = new Date();
      const clave = generarClaveNumerica(company.identificacion, consecutivo, fechaEmision);
      const xml = construirXmlComprobante(tipoDocumento, {
        clave, consecutivo, fechaEmision, emisor: emisorDe(company), receptor: receptorParaXml(receptor),
        condicionVenta, mediosPago, plazoCredito, lineas, resumen, detalleMax: p.detalleMax,
        referencia: { tipoDocumento: tipoDocReferencia(factura.tipoDocumento), numero: factura.clave, fechaEmision: factura.fechaEmision, codigo: codigoReferencia, razon: motivo }
      });
      let xmlFirmado: string;
      try {
        xmlFirmado = await firmarComprobante(xml, cert, p);
      } catch (err: any) {
        throw Object.assign(new Error(`No se pudo firmar la nota: ${err.message}`), { status: 400 });
      }
      return insertarDocumento(connection, {
        idCompania: factura.idCompania, idCita: null, idConsulta: null, idPaciente: factura.idPaciente, tipoDocumento, clave, consecutivo,
        fechaEmision: fechaEmisionCR(fechaEmision), ambiente: credenciales.ambiente, lineas, resumen, estado: "PENDIENTE", mensajeError: null,
        condicionVenta, plazoCredito, mediosPago, montoRecibido: null, idFacturaReferencia: factura.id, idCaso: factura.idCaso ?? null, motivoAnulacion: motivo, xmlFirmado,
        receptor, correoCopiaPaciente: !!Number(leerCampo(factura, "correo_copia_paciente", "correoCopiaPaciente") ?? 0), notaEfecto, procesandoHasta
      });
    };

    const id = dbConnected && pool ? await enTransaccion(armar) : await armar(null);
    return transmitirYRecargar(id, procesandoHasta);
  }

  /**
   * Receptor de una Nota: la copia guardada en el comprobante original; si el original es anterior a
   * esa copia, el receptor que quedó en su XML firmado (aunque los datos del paciente hayan cambiado
   * después); y solo si no hay XML, el paciente.
   */
  function receptorDeOriginal(factura: any, paciente: Patient): ReceptorSnapshot {
    const guardado = receptorGuardado(factura);
    if (guardado) return guardado;
    const desdeXml = receptorDesdeXml(leerCampo(factura, "xml_firmado", "xmlFirmado"));
    if (desdeXml.encontrado) {
      if (!desdeXml.receptor) return { tipoIdentificacion: null, identificacion: null, nombre: paciente?.nombreCompleto ?? "", correo: paciente?.correoElectronico || null, codigoActividad: null, esTercero: false };
      const r = desdeXml.receptor;
      return { tipoIdentificacion: r.tipoIdentificacion, identificacion: r.identificacion, nombre: r.nombre, correo: r.correoElectronico ?? null, codigoActividad: r.codigoActividad ?? null, esTercero: false };
    }
    return receptorDesdePaciente(paciente);
  }

  // Ajuste de la CxC de una factura a crédito por una Nota (montos en colones, `delta` > 0 aumenta).
  // - Nota de Débito: suma al total y al saldo; una cuenta ya PAGADA vuelve a PENDIENTE (el
  //   paciente vuelve a deber), y si la factura nunca tuvo CxC se le crea una.
  // - Nota de Crédito parcial: resta solo hasta el saldo (el total baja lo mismo, así nunca queda
  //   por debajo de lo ya cobrado); si el saldo llega a 0 queda PAGADA. Si la cuenta ya estaba
  //   pagada, todo lo acreditado es dinero del cliente.
  // Devuelve el saldo a favor del cliente (lo acreditado que excede lo que todavía debía) y la
  // cuenta por cobrar de la que sale. Con BD lo hacen sp_cxc_aplicar_debito_nota / sp_cxc_aplicar_credito_nota
  // (el de crédito ya registra el saldo a favor, origen NOTA_CREDITO, a nombre de `idNota`); sin BD,
  // quien llama lo registra en localSaldosFavor.
  async function ajustarCxcPorNota(connection: any | null, factura: any, delta: number, idNota: number | null = null): Promise<{ saldoAFavor: number; idCuenta: number | null }> {
    const redondear = redondearMonto;
    const sinSaldo = { saldoAFavor: 0, idCuenta: null as number | null };
    if (connection) {
      await fijarUsuarioAuditoria(connection, USUARIO_SISTEMA);
      if (delta > 0) {
        await llamarProcedimiento(connection, "sp_cxc_aplicar_debito_nota", [factura.idCompania, factura.id, factura.idPaciente, factura.consecutivo, factura.plazoCredito ?? null, fechaCR(), delta, USUARIO_SISTEMA]);
        return sinSaldo;
      }
      const r = primeraFila(await llamarProcedimiento(connection, "sp_cxc_aplicar_credito_nota", [factura.idCompania, factura.id, factura.idPaciente, idNota, -delta, USUARIO_SISTEMA]));
      return { saldoAFavor: Number(r.saldoAFavor) || 0, idCuenta: r.idCuenta ?? null };
    }
    const cuenta: any = localCuentasCobrar.find(c => c.idFactura === factura.id);

    if (!cuenta) {
      if (delta <= 0) return sinSaldo;
      const fechaEmision = fechaCR();
      const nueva = {
        idCompania: factura.idCompania, idFactura: factura.id, facturaConsecutivo: factura.consecutivo, idPaciente: factura.idPaciente,
        fechaEmision, fechaVencimiento: sumarDiasCR(fechaEmision, factura.plazoCredito), plazoDias: factura.plazoCredito,
        montoTotal: redondear(delta), saldoPendiente: redondear(delta), estado: "PENDIENTE" as const, creadaEn: new Date().toISOString()
      };
      localCuentasCobrar.push({ id: Math.max(0, ...localCuentasCobrar.map(c => c.id), 0) + 1, ...nueva });
      return sinSaldo;
    }
    if (cuenta.estado === "ANULADA") return sinSaldo;

    let montoTotal = Number(cuenta.montoTotal);
    let saldoPendiente = Number(cuenta.saldoPendiente);
    let estado = cuenta.estado;
    let saldoAFavor = 0;
    if (delta > 0) {
      montoTotal = redondear(montoTotal + delta);
      saldoPendiente = redondear(saldoPendiente + delta);
      estado = "PENDIENTE";
    } else {
      ({ montoTotal, saldoPendiente, estado, saldoAFavor } = aplicarCreditoACuenta({ montoTotal, saldoPendiente, estado }, -delta));
    }

    Object.assign(cuenta, { montoTotal, saldoPendiente, estado });
    return { saldoAFavor, idCuenta: cuenta.id };
  }

  // Nota informativa en la Nota de Crédito que generó un saldo a favor (el registro vive en
  // saldos_favor_clientes). estadoTrasConsulta la conserva cuando Hacienda acepta la nota.
  const MARCA_SALDO_A_FAVOR = "Saldo a favor del paciente:"; // se conserva el texto: hay notas ya guardadas con esta marca

  // Mueve existencias de las líneas ARTICULO de una Nota: `signo` +1 repone (Nota de Crédito), −1
  // descuenta (Nota de Débito, que es una entrega adicional). También la usa la anulación.
  //
  // No se recorta a 0: el kardex (movimientos_inventario) tiene que cuadrar con el stock.
  async function moverStockPorNota(connection: any | null, idCompania: number, lineas: any[], signo: 1 | -1, referencia: string, motivo: string): Promise<void> {
    for (const l of lineas) {
      if (l.tipo !== "ARTICULO" || !l.idServicio) continue;
      if (connection) {
        const [servicioRows] = await connection.query("SELECT stock FROM servicios WHERE id_servicio = ? AND idCompania = ? FOR UPDATE", [l.idServicio, idCompania]);
        if ((servicioRows as any[]).length === 0) continue;
        const stockResultante = (Number((servicioRows as any[])[0]?.stock) || 0) + signo * Number(l.cantidad);
        await connection.query("UPDATE servicios SET stock = ? WHERE id_servicio = ?", [stockResultante, l.idServicio]);
        await connection.query(
          `INSERT INTO movimientos_inventario (idCompania, idServicio, tipo, cantidad, stockResultante, referencia, notas, creadoPor, creadoEn) VALUES (?, ?, '${signo > 0 ? "DEVOLUCION_VENTA" : "VENTA"}', ?, ?, ?, ?, ?, ?)`,
          [idCompania, l.idServicio, signo * Number(l.cantidad), stockResultante, referencia, motivo, null, new Date().toISOString()]
        );
      } else {
        const servicio = localServicios.find(s => s.id === l.idServicio && s.idCompania === idCompania);
        if (servicio) servicio.stock = (servicio.stock || 0) + signo * Number(l.cantidad);
      }
    }
  }

  // Nota de Crédito PARCIAL (o total sin marcar la factura como ANULADA): corrige el monto de un
  // comprobante ya emitido acreditando cantidades específicas de sus líneas originales. Código de
  // referencia '02' ("Corrige monto") — nunca '01' (reservado a anulación total vía /anular).
  app.post("/api/facturas/:id/nota-credito", requireAuth, unaOperacionALaVez(candadoPorFactura, async (req, res) => {
    try {
      // Una Nota de Crédito "parcial" puede acreditar todo lo vendido: repone existencias y salda la
      // deuda igual que anular. Exige lo mismo que anular, o sería la forma de saltarse ese permiso.
      const session = sessionOf(req);
      if (session.rol !== "Administrador" && !isSaasAdmin(session)) {
        return res.status(403).json({ error: "Solo un usuario Administrador puede emitir Notas de Crédito." });
      }
      if (dbConnected && pool && !(await exigirProcedimientos(res))) return;
      if (req.body.modoPrueba === true) return res.status(400).json({ error: MENSAJE_SIN_MODO_PRUEBA });
      const motivo = String(req.body.motivo || "").trim().slice(0, RAZON_MAX);
      if (!motivo) return res.status(400).json({ error: "Indique el motivo de la Nota de Crédito." });
      const lineasBody: Array<{ idServicio: number; cantidad: number }> = req.body.lineas || [];
      if (lineasBody.length === 0) return res.status(400).json({ error: "Seleccione al menos una línea a acreditar." });

      const datos = await cargarFacturaParaAjuste(req, res);
      if (!datos) return;
      const { factura, company, paciente, lineasOriginales } = datos;
      const idCompania = factura.idCompania;
      const p = await parametrosFacturacion();
      const { cert, credenciales } = await exigirConfigHacienda(idCompania, factura.ambiente, company);

      // Hacienda exige que la suma de ajustes nunca supere el comprobante original.
      const acreditadoPorServicio = await cantidadesAcreditadas(factura.id);
      const lineasInput: any[] = [];
      for (const pedida of lineasBody) {
        const idServicio = parseInt(pedida.idServicio as any);
        const cantidad = parseFloat(pedida.cantidad as any);
        if (!Number.isFinite(cantidad) || cantidad <= 0) return res.status(400).json({ error: "Cada línea a acreditar debe tener una cantidad mayor a 0." });
        const originales = lineasOriginales.filter((l: any) => l.idServicio === idServicio);
        if (originales.length === 0) return res.status(400).json({ error: `El comprobante original no tiene una línea con el servicio ${idServicio}.` });
        const original = originales[0];
        // Servicios de precio variable: varias líneas del mismo servicio pueden tener montos distintos, y
        // aquí las líneas se identifican por servicio; acreditar con el precio de la primera sería incorrecto.
        if (originales.some((l: any) => Math.abs(Number(l.precioUnitario) - Number(original.precioUnitario)) > 1e-9)) {
          return res.status(400).json({ error: `"${original.detalle}": el comprobante tiene varias líneas de este servicio con montos distintos (precio variable); no se puede acreditar parcialmente. Anule el comprobante completo.` });
        }
        const vendido = originales.reduce((s: number, l: any) => s + Number(l.cantidad), 0);
        const yaAcreditado = acreditadoPorServicio.get(idServicio) || 0;
        const disponible = vendido - yaAcreditado;
        if (cantidad > disponible + 1e-9) {
          return res.status(400).json({ error: `"${original.detalle}": solo quedan ${disponible} unidad(es) por acreditar (ya se acreditaron ${yaAcreditado} de ${vendido}).` });
        }
        // Lo pedido en esta misma nota también cuenta.
        acreditadoPorServicio.set(idServicio, yaAcreditado + cantidad);
        lineasInput.push(lineaParaNota(original, cantidad));
      }

      const lineasCalculadas = calcularLineas(lineasInput).map((l, i) => ({ ...l, idServicio: lineasInput[i].idServicio, tipo: lineasInput[i].tipo }));
      const resumen = calcularResumen(lineasCalculadas);

      const notaCredito = await emitirNota({
        tipoDocumento: "03", factura, company, paciente, lineas: lineasCalculadas, resumen, motivo, codigoReferencia: "02", notaEfecto: "CREDITO",
        medioPago: factura.medioPago || "01", cert, credenciales, p
      });
      const r = resultadoNota(notaCredito);
      if (r === "FALLIDA") {
        return res.status(502).json({ error: mensajeNotaNoTransmitida("Nota de Crédito", notaCredito, "No se acreditó nada"), notaCredito });
      }
      res.json(r === "EN_COLA" ? { ...notaCredito, aviso: avisoNotaEnCola("Nota de Crédito", notaCredito, "Lo acreditado") } : notaCredito);
    } catch (err: any) {
      console.error("[Hacienda] Error emitiendo Nota de Crédito parcial:", err?.message || err);
      res.status(err.status || (err instanceof ParametroFaltanteError ? 503 : 500)).json({ error: mensajeErrorPublico(err) });
    }
  }));

  // Nota de Débito (total o parcial): agrega un cargo adicional sobre un comprobante ya emitido.
  // Las líneas son nuevas — se toman del catálogo VIGENTE de servicios, igual que POST /api/facturas.
  app.post("/api/facturas/:id/nota-debito", requireAuth, unaOperacionALaVez(candadoPorFactura, async (req, res) => {
    try {
      // Mismo permiso que Notas de Crédito y anular: es un comprobante irreversible ante Hacienda
      // que además mueve inventario y cuentas por cobrar (antes no se exigía).
      const session = sessionOf(req);
      if (session.rol !== "Administrador" && !isSaasAdmin(session)) {
        return res.status(403).json({ error: "Solo un usuario Administrador puede emitir Notas de Débito." });
      }
      if (dbConnected && pool && !(await exigirProcedimientos(res))) return;
      if (req.body.modoPrueba === true) return res.status(400).json({ error: MENSAJE_SIN_MODO_PRUEBA });
      const motivo = String(req.body.motivo || "").trim().slice(0, RAZON_MAX);
      if (!motivo) return res.status(400).json({ error: "Indique el motivo de la Nota de Débito." });
      const lineasBody: Array<{ idServicio: number; cantidad: number }> = req.body.lineas || [];
      if (lineasBody.length === 0) return res.status(400).json({ error: "Agregue al menos un servicio a debitar." });
      const medioPago = String(req.body.medioPago || "01");
      const [p, catalogo] = await Promise.all([parametrosFacturacion(), catalogosHacienda()]);
      if (!codigoEnCatalogo(catalogo, "MEDIO_PAGO", medioPago)) return res.status(400).json({ error: "Medio de pago inválido: no está en el catálogo de Hacienda." });

      const datos = await cargarFacturaParaAjuste(req, res);
      if (!datos) return;
      const { factura, company, paciente } = datos;
      const idCompania = factura.idCompania;
      const { cert, credenciales } = await exigirConfigHacienda(idCompania, factura.ambiente, company);

      let serviciosDisponibles: Servicio[];
      if (dbConnected && pool) {
        const [servicioRows] = await pool.query("SELECT * FROM servicios WHERE idCompania = ?", [idCompania]);
        serviciosDisponibles = (servicioRows as any[]).map(row => normalizeRow(row, 'id_servicio'));
      } else {
        serviciosDisponibles = localServicios.filter(s => s.idCompania === idCompania);
      }

      const lineasInput: any[] = [];
      const cabysDeLineas: Array<{ codigoCabys: string; nombre: string }> = [];
      // Se chequea contra lo pedido en TODAS las líneas del mismo artículo, y antes de transmitir.
      const pedidoPorArticulo = new Map<number, number>();
      for (const l of lineasBody) {
        const servicio = serviciosDisponibles.find(s => s.id === parseInt(l.idServicio as any));
        if (!servicio) return res.status(400).json({ error: `Servicio ${l.idServicio} no encontrado.` });
        if (!servicio.codigoCabys) return res.status(400).json({ error: `El servicio "${servicio.nombre}" no tiene un código CABYS configurado.` });
        if (servicio.precioVariable) return res.status(400).json({ error: `El servicio "${servicio.nombre}" es de precio variable y no se puede usar en una Nota de Débito (su precio no está en el catálogo).` });
        const cantidad = parseFloat((l.cantidad as any) || 1);
        if (!Number.isFinite(cantidad) || cantidad <= 0) return res.status(400).json({ error: `La cantidad de "${servicio.nombre}" debe ser mayor a 0.` });
        const pedido = (pedidoPorArticulo.get(servicio.id) || 0) + cantidad;
        pedidoPorArticulo.set(servicio.id, pedido);
        if (servicio.tipo === 'ARTICULO' && (servicio.stock || 0) < pedido) {
          return res.status(400).json({ error: `Existencias insuficientes de "${servicio.nombre}" (disponible: ${servicio.stock || 0}, solicitado: ${pedido}).` });
        }
        const detalle = recortarDetalle(servicio.nombre, p.detalleMax);
        const errDetalle = errorDetalle(detalle, p.detalleMin, p.detalleMax);
        if (errDetalle) return res.status(400).json({ error: errDetalle });
        const unidadLinea = servicio.unidadMedida || unidadPorOmision(esMercanciaPorCabys(servicio.codigoCabys), p);
        const errUnidad = errorUnidadDeServicio(unidadLinea, servicio.codigoCabys, servicio.tipo, servicio.nombre, p, catalogo);
        if (errUnidad) return res.status(400).json({ error: `${errUnidad} Corríjala en Configuración de Empresa.` });
        cabysDeLineas.push({ codigoCabys: servicio.codigoCabys, nombre: servicio.nombre });
        lineasInput.push({
          codigoCabys: servicio.codigoCabys, detalle, unidadMedida: unidadLinea,
          cantidad, precioUnitario: servicio.precio,
          porcentajeIva: servicio.porcentajeIva != null ? servicio.porcentajeIva : company.ivaPorDefecto,
          idServicio: servicio.id, tipo: servicio.tipo || 'SERVICIO'
        });
      }
      // Igual que al facturar: un CABYS inexistente haría que Hacienda rechace la nota (se revisa antes de numerar).
      const errCabysNota = await errorCabysInexistente(cabysDeLineas, "Corríjalo en Configuración de Empresa (busque el CABYS por descripción).");
      if (errCabysNota) return res.status(400).json({ error: errCabysNota });

      const lineasCalculadas = calcularLineas(lineasInput).map((l, i) => ({ ...l, idServicio: lineasInput[i].idServicio, tipo: lineasInput[i].tipo }));
      const resumen = calcularResumen(lineasCalculadas);

      const notaDebito = await emitirNota({
        tipoDocumento: "02", factura, company, paciente, lineas: lineasCalculadas, resumen, motivo, codigoReferencia: "02", notaEfecto: "DEBITO",
        medioPago, cert, credenciales, p
      });
      const r = resultadoNota(notaDebito);
      if (r === "FALLIDA") {
        return res.status(502).json({ error: mensajeNotaNoTransmitida("Nota de Débito", notaDebito, "No se cargó nada"), notaDebito });
      }
      res.json(r === "EN_COLA" ? { ...notaDebito, aviso: avisoNotaEnCola("Nota de Débito", notaDebito, "El cargo") } : notaDebito);
    } catch (err: any) {
      console.error("[Hacienda] Error emitiendo Nota de Débito:", err?.message || err);
      res.status(err.status || (err instanceof ParametroFaltanteError ? 503 : 500)).json({ error: mensajeErrorPublico(err) });
    }
  }));

  // Vuelve a CONSULTAR a Hacienda el estado de un comprobante. Nunca lo reenvía. Sirve para uno
  // ENVIADO que no resolvió durante el sondeo, uno en ERROR que quizás sí le llegó, o uno en cola.
  app.post("/api/facturas/:id/estado", requireAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const factura = await cargarFacturaPorId(id);
      if (!factura) return res.status(404).json({ error: "Factura no encontrada." });
      if (!canAccessCompany(sessionOf(req), factura.idCompania)) {
        return res.status(403).json({ error: "No autorizado." });
      }
      if (factura.estado === "SIMULADA") {
        return res.status(400).json({ error: "Este comprobante es de prueba: nunca se envió a Hacienda." });
      }

      const credenciales = await cargarCredencialesAtv(factura.idCompania);
      if (!credenciales) return res.status(400).json({ error: "No hay credenciales ATV configuradas para esta empresa." });
      if (credenciales.ambiente === "PRUEBAS_LOCAL") {
        return res.status(400).json({ error: "La empresa está en ambiente de pruebas locales: no hay nada que consultar en Hacienda." });
      }
      // Las credenciales de SANDBOX y PRODUCCIÓN son distintas y cada ambiente solo conoce sus claves.
      if (factura.ambiente && credenciales.ambiente !== factura.ambiente) {
        return res.status(400).json({ error: `Este comprobante se emitió en ${factura.ambiente} y la empresa está configurada en ${credenciales.ambiente}: no se puede consultar con estas credenciales.` });
      }

      // Se reclama el comprobante en el estado leído: si la cola lo está trabajando, no se toca.
      const lease = await reclamarDocumento(id, factura.estado);
      if (!lease) return res.status(409).json({ error: MENSAJE_EN_PROCESO });

      let consulta: EstadoHaciendaResultado;
      try {
        const endpoints = await endpointsHaciendaPara(credenciales.ambiente);
        const token = await tokenParaConsulta(factura.idCompania, credenciales, endpoints);
        consulta = await consultarEstadoHacienda(endpoints, token, factura.clave, (await parametrosFacturacion()).fetchTimeoutMs);
        if (consulta.httpStatus === 401 || consulta.httpStatus === 403) invalidarTokenHacienda(factura.idCompania, credenciales);
      } catch (err: any) {
        await guardarCambiosEnvio(id, { liberar: true }, lease);
        return res.status(502).json({ error: `No se pudo consultar a Hacienda en este momento (${err.message}). Intente de nuevo en unos minutos.` });
      }
      if (consulta.estado === "error") {
        await guardarCambiosEnvio(id, { liberar: true }, lease);
        return res.status(502).json({ error: `No se pudo consultar a Hacienda en este momento${consulta.detalleMensaje ? ` (${consulta.detalleMensaje})` : ""}. Intente de nuevo en unos minutos.` });
      }

      let { estado: nuevoEstado, mensajeError } = estadoTrasConsulta(factura, consulta);
      // Un estado final (ACEPTADA/RECHAZADA) nunca retrocede por una consulta.
      if ((factura.estado === "ACEPTADA" || factura.estado === "RECHAZADA") && nuevoEstado !== factura.estado) {
        nuevoEstado = factura.estado;
        mensajeError = factura.mensajeError ?? null;
      }
      // Un comprobante anterior a la cola que Hacienda no tiene no se debe reenviar solo.
      const guardado = await guardarEstadoConsultado(id, nuevoEstado, mensajeError, consulta.respuestaXmlBase64, consulta.estado, lease);
      if (!guardado) return res.status(409).json({ error: MENSAJE_EN_PROCESO });
      if (nuevoEstado !== factura.estado) await trasCambioDeEstado(id, factura.estado, nuevoEstado);

      const actualizada = await cargarFacturaPorId(id);
      res.json({ id, estado: actualizada?.estado ?? nuevoEstado, mensajeError: actualizada?.mensajeError ?? mensajeError, estadoHacienda: consulta.estado, factura: documentoParaCliente(actualizada, await lineasDeFactura(actualizada)) });
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Vuelve a poner en cola un comprobante en ERROR (agotó los intentos automáticos o Hacienda no lo
  // recibió). Transmite el MISMO XML firmado: nunca lo vuelve a firmar. Si su envío fue incierto,
  // primero se consulta la clave (ver ejecutarCicloEnvio). Solo Administrador.
  app.post("/api/facturas/:id/reintentar-envio", requireAuth, unaOperacionALaVez(candadoPorFactura, async (req, res) => {
    try {
      const session = sessionOf(req);
      if (session.rol !== "Administrador" && !isSaasAdmin(session)) {
        return res.status(403).json({ error: "Solo un usuario Administrador puede reintentar el envío." });
      }
      const id = parseInt(req.params.id);
      const doc = await cargarFacturaPorId(id);
      if (!doc) return res.status(404).json({ error: "Comprobante no encontrado." });
      if (!canAccessCompany(session, doc.idCompania)) return res.status(403).json({ error: "No autorizado." });
      if (esCompaniaPlataforma(doc.idCompania)) return res.status(403).json({ error: MENSAJE_PLATAFORMA_SIN_COMPROBANTES });
      if (doc.estado !== "ERROR") return res.status(400).json({ error: "Solo se puede reintentar el envío de un comprobante en ERROR." });
      if (!leerCampo(doc, "xml_firmado", "xmlFirmado")) return res.status(400).json({ error: "Este comprobante no tiene XML firmado guardado: emítalo de nuevo." });
      const p = await parametrosFacturacion();
      // Un solo UPDATE condicional reclama la fila y la devuelve a la cola: solo gana si sigue en
      // ERROR y nadie la tiene reclamada. Si su POST pudo haber llegado, sigue en ERROR (la cola solo
      // consulta); si no, vuelve a PENDIENTE. El administrador decide: ya no se trata como legado.
      const lease = nuevaLease(p.cola.bloqueoSeg);
      let reclamado = false;
      if (dbConnected && pool) {
        const [r] = await pool.query(
          `UPDATE facturas SET estado = IF(hacienda_post_realizado = 1, 'ERROR', 'PENDIENTE'), hacienda_intentos = 0, hacienda_consultas = 0,
             hacienda_proximo_intento = NULL, hacienda_error_detalle = NULL, hacienda_origen_legado = 0, hacienda_procesando_hasta = ?
           WHERE id_factura = ? AND estado = 'ERROR' AND (hacienda_procesando_hasta IS NULL OR hacienda_procesando_hasta < ?)`,
          [lease, id, new Date()]
        );
        reclamado = (r as any).affectedRows === 1;
      } else {
        const local: any = localFacturas.find(f => f.id === id);
        const libre = !local?.haciendaProcesandoHasta || new Date(local.haciendaProcesandoHasta).getTime() < Date.now();
        if (local && local.estado === "ERROR" && libre) {
          Object.assign(local, { estado: local.haciendaPostRealizado ? "ERROR" : "PENDIENTE", haciendaIntentos: 0, haciendaConsultas: 0, haciendaProximoIntento: null, haciendaErrorDetalle: null, haciendaOrigenLegado: false, haciendaProcesandoHasta: lease });
          reclamado = true;
        }
      }
      if (!reclamado) return res.status(409).json({ error: MENSAJE_EN_PROCESO });
      res.json(await transmitirYRecargar(id, lease));
    } catch (err: any) {
      res.status(err instanceof ParametroFaltanteError ? 503 : 500).json({ error: mensajeErrorPublico(err) });
    }
  }));

  // Reintento con CLAVE NUEVA de un comprobante RECHAZADO (se corrigió la causa: datos de la
  // empresa, del receptor, CABYS…): consecutivo nuevo, clave nueva y FechaEmision nueva (reusar la
  // fecha vieja provoca el error -53), se vuelve a firmar y se transmite. La clave, el consecutivo y
  // la respuesta rechazados quedan en factura_historial_rechazos para auditoría. Solo Administrador.
  app.post("/api/facturas/:id/reintentar-clave-nueva", requireAuth, unaOperacionALaVez(candadoPorFactura, async (req, res) => {
    try {
      const session = sessionOf(req);
      if (session.rol !== "Administrador" && !isSaasAdmin(session)) {
        return res.status(403).json({ error: "Solo un usuario Administrador puede reintentar un comprobante rechazado." });
      }
      const id = parseInt(req.params.id);
      const doc = await cargarFacturaPorId(id);
      if (!doc) return res.status(404).json({ error: "Comprobante no encontrado." });
      if (!canAccessCompany(session, doc.idCompania)) return res.status(403).json({ error: "No autorizado." });
      if (esCompaniaPlataforma(doc.idCompania)) return res.status(403).json({ error: MENSAJE_PLATAFORMA_SIN_COMPROBANTES });
      if (doc.estado !== "RECHAZADA") return res.status(400).json({ error: "Solo se puede reintentar con clave nueva un comprobante que Hacienda rechazó." });
      const tipoOriginal = String(doc.tipoDocumento);
      if (!esTipoNumeracion(tipoOriginal)) return res.status(400).json({ error: "Tipo de comprobante no soportado." });
      const esNota = esTipoNota(tipoOriginal);
      const notaEfecto = leerCampo(doc, "nota_efecto", "notaEfecto");
      if (esNota && !notaEfecto) {
        return res.status(409).json({ error: "Esta nota es anterior al reintento automático y su efecto no se puede reconstruir: emita una nota nueva." });
      }

      const idCompania = doc.idCompania;
      const [p, { company, paciente }] = await Promise.all([parametrosFacturacion(), cargarEmpresaYPaciente(idCompania, doc.idPaciente)]);
      if (!company) return res.status(404).json({ error: "Empresa no encontrada." });
      const { cert, credenciales } = await exigirConfigHacienda(idCompania, doc.ambiente, company);

      // Receptor: la copia guardada (o el paciente en comprobantes viejos). Factura/Tiquete se
      // vuelve a decidir: un rechazo por receptor sin identificación válida pasa a Tiquete.
      const receptor = receptorGuardado(doc) ?? (paciente ? receptorDesdePaciente(paciente) : null);
      if (!receptor) return res.status(404).json({ error: "No se encontró el receptor del comprobante." });
      let tipoNuevo: TipoNumeracion = tipoOriginal;
      if (!esNota) {
        const decision = decidirTipoComprobante(receptor, doc.condicionVenta || "01", p.condicionesExigenReceptor);
        if (decision.error) return res.status(400).json({ error: decision.error });
        tipoNuevo = decision.tipoDocumento;
      }

      let referencia: any = undefined;
      if (esNota) {
        const original = await cargarFacturaPorId(doc.idFacturaReferencia);
        if (!original || original.idCompania !== idCompania) return res.status(404).json({ error: "No se encontró el comprobante que referencia esta nota." });
        referencia = { tipoDocumento: tipoDocReferencia(original.tipoDocumento), numero: original.clave, fechaEmision: original.fechaEmision, codigo: notaEfecto === "ANULACION" ? "01" : "02", razon: String(doc.motivoAnulacion || "") };
      }

      const lineasGuardadas = await lineasDeFactura(doc);

      // Las líneas guardadas conservan el CABYS y la unidad que tenía el servicio al emitir. Si el
      // rechazo fue por un CABYS inexistente y el usuario ya lo corrigió en el servicio, reenviar la
      // línea guardada repetiría el error. Por eso, antes de recalcular, se refrescan SOLO el
      // código CABYS y la unidad desde el catálogo actual de servicios (precio, cantidad, descuento,
      // IVA y detalle quedan tal como se emitieron) y se persisten en factura_lineas.
      const serviciosActuales: any[] = dbConnected && pool
        ? ((await pool.query("SELECT * FROM servicios WHERE idCompania = ?", [idCompania]))[0] as any[]).map(row => normalizeRow(row, 'id_servicio'))
        : localServicios.filter(s => s.idCompania === idCompania);
      const refrescoPorServicio = new Map<number, { codigoCabys: string; unidadMedida: string }>();
      for (const l of lineasGuardadas) {
        if (l.idServicio == null) continue;
        const servicio = serviciosActuales.find(s => s.id === l.idServicio);
        if (!servicio?.codigoCabys) continue; // servicio borrado o sin CABYS: queda la línea guardada
        refrescoPorServicio.set(l.idServicio, {
          codigoCabys: servicio.codigoCabys,
          unidadMedida: servicio.unidadMedida || unidadPorOmision(esMercanciaPorCabys(servicio.codigoCabys), p)
        });
      }
      const lineasRefrescadas = lineasGuardadas.map((l: any) => ({ ...l, ...(l.idServicio != null ? refrescoPorServicio.get(l.idServicio) : undefined) }));
      // Misma regla que al emitir: un CABYS inexistente se corta ANTES de consumir un consecutivo.
      const errCabys = await errorCabysInexistente(
        lineasRefrescadas.map((l: any) => ({ codigoCabys: l.codigoCabys, nombre: l.detalle })),
        "Corrija el código CABYS del servicio en Configuración de Empresa y vuelva a intentarlo."
      );
      if (errCabys) return res.status(400).json({ error: errCabys });

      const lineasInput = lineasRefrescadas.map((l: any) => lineaParaNota(l, Number(l.cantidad)));
      const lineas = calcularLineas(lineasInput).map((l, i) => ({ ...l, idServicio: lineasInput[i].idServicio, tipo: lineasInput[i].tipo }));
      const resumen = calcularResumen(lineas);
      const condicionVenta = doc.condicionVenta || "01";
      let medios: MedioPagoComprobante[] = [];
      if (condicionVenta !== "02") {
        const guardados = documentoParaCliente(doc).mediosPago as MedioPagoComprobante[] | null;
        medios = cuadrarMediosPago(guardados && guardados.length > 0 ? guardados : [{ tipo: doc.medioPago || "01", monto: resumen.totalComprobante }], resumen.totalComprobante);
      }
      const plazoCredito = condicionVenta === "02" ? doc.plazoCredito ?? null : null;
      const xmlViejo = leerCampo(doc, "xml_firmado", "xmlFirmado") ?? null;
      const respuestaVieja = leerCampo(doc, "respuesta_hacienda", "respuestaHacienda") ?? null;

      const lease = nuevaLease(p.cola.bloqueoSeg);
      const rehacer = async (connection: any | null) => {
        if (connection) {
          const [rows] = await connection.query("SELECT estado FROM facturas WHERE id_factura = ? FOR UPDATE", [id]);
          if ((rows as any[])[0]?.estado !== "RECHAZADA") throw Object.assign(new Error("El comprobante cambió de estado mientras tanto; recargue la página."), { status: 409 });
        }
        // Una Nota se revisa de nuevo DENTRO del bloqueo: el original sigue aceptado (no anulado),
        // no hay otra nota en cola, incierta o con efectos pendientes, y lo acreditado no supera
        // el comprobante original (pudo haber otras Notas de Crédito desde el rechazo).
        if (esNota) await verificarReintentoNota(connection, doc, notaEfecto, lineas);
        if (connection) {
          await connection.query(
            "INSERT INTO factura_historial_rechazos (id_factura, idCompania, tipoDocumento, clave, consecutivo, fechaEmision, mensajeError, respuesta_hacienda, xml_firmado, reemplazadaEn, reemplazadaPor) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [id, idCompania, tipoOriginal, doc.clave, doc.consecutivo, doc.fechaEmision, doc.mensajeError ?? null, respuestaVieja, xmlViejo, new Date(), session.userId]
          );
        }
        // Persistir el CABYS/unidad refrescados para que el comprobante guardado coincida con el XML reenviado.
        if (connection) {
          for (const [idServicio, r] of refrescoPorServicio) {
            await connection.query("UPDATE factura_lineas SET codigo_cabys = ?, unidad_medida = ? WHERE id_factura = ? AND id_servicio = ?", [r.codigoCabys, r.unidadMedida, id, idServicio]);
          }
        } else {
          const localDoc: any = localFacturas.find(f => f.id === id);
          if (localDoc) {
            const guardadas: any[] = typeof localDoc.lineas === "string" ? JSON.parse(localDoc.lineas) : (localDoc.lineas || []);
            const actualizadas = guardadas.map(l => ({ ...l, ...(l.idServicio != null ? refrescoPorServicio.get(l.idServicio) : undefined) }));
            localDoc.lineas = typeof localDoc.lineas === "string" ? JSON.stringify(actualizadas) : actualizadas;
          }
        }
        const consecutivo = await reservarConsecutivo(connection, idCompania, tipoNuevo);
        const fechaEmision = new Date();
        const clave = generarClaveNumerica(company.identificacion, consecutivo, fechaEmision);
        const xml = construirXmlComprobante(tipoNuevo, {
          clave, consecutivo, fechaEmision, emisor: emisorDe(company), receptor: receptorParaXml(receptor),
          condicionVenta, mediosPago: medios, plazoCredito, lineas, resumen, detalleMax: p.detalleMax, referencia
        });
        let xmlFirmado: string;
        try {
          xmlFirmado = await firmarComprobante(xml, cert, p);
        } catch (err: any) {
          throw Object.assign(new Error(`No se pudo firmar el comprobante: ${err.message}`), { status: 400 });
        }
        const fechaTexto = fechaEmisionCR(fechaEmision);
        if (connection) {
          await connection.query(
            `UPDATE facturas SET tipoDocumento = ?, clave = ?, consecutivo = ?, fechaEmision = ?, xml_firmado = ?, respuesta_hacienda = NULL, estado = 'PENDIENTE', mensajeError = NULL,
               medios_pago = ?, hacienda_intentos = 0, hacienda_consultas = 0, hacienda_post_realizado = 0, hacienda_ultimo_post = NULL, hacienda_origen_legado = 0,
               hacienda_proximo_intento = NULL, hacienda_error_detalle = NULL, hacienda_procesando_hasta = ?,
               correo_enviado = 0, correo_reclamado_en = NULL, correo_error = NULL WHERE id_factura = ?`,
            [tipoNuevo, clave, consecutivo, fechaTexto, xmlFirmado, JSON.stringify(medios), lease, id]
          );
          // La cuenta por cobrar sigue a la factura: nuevo consecutivo y, con la fecha nueva, el mismo plazo en días.
          const [filasCxc] = await connection.query("SELECT id, plazoDias FROM cuentas_cobrar WHERE idFactura = ? FOR UPDATE", [id]);
          const cuentaCxc = (filasCxc as any[])[0];
          if (cuentaCxc) {
            const emisionCxc = fechaTexto.split("T")[0];
            await connection.query(
              "UPDATE cuentas_cobrar SET facturaConsecutivo = ?, fechaEmision = ?, fechaVencimiento = ? WHERE id = ?",
              [consecutivo, emisionCxc, sumarDiasCR(emisionCxc, Number(cuentaCxc.plazoDias)), cuentaCxc.id]
            );
          }
        } else {
          const local: any = localFacturas.find(f => f.id === id);
          local.historialRechazos = [...(local.historialRechazos || []), { tipoDocumento: tipoOriginal, clave: doc.clave, consecutivo: doc.consecutivo, fechaEmision: doc.fechaEmision, mensajeError: doc.mensajeError ?? null, reemplazadaEn: new Date().toISOString(), reemplazadaPor: session.userId }];
          Object.assign(local, { tipoDocumento: tipoNuevo, clave, consecutivo, fechaEmision: fechaTexto, xmlFirmado, respuestaHacienda: null, estado: "PENDIENTE", mensajeError: null, mediosPago: medios, haciendaIntentos: 0, haciendaConsultas: 0, haciendaPostRealizado: false, haciendaUltimoPost: null, haciendaOrigenLegado: false, haciendaProximoIntento: null, haciendaErrorDetalle: null, haciendaProcesandoHasta: lease, correoEnviado: 0, correoError: null });
          const cxc = localCuentasCobrar.find(c => c.idFactura === id);
          if (cxc) {
            const emisionCxc = fechaTexto.split("T")[0];
            Object.assign(cxc, { facturaConsecutivo: consecutivo, fechaEmision: emisionCxc, fechaVencimiento: sumarDiasCR(emisionCxc, cxc.plazoDias) });
          }
        }
      };
      try {
        if (dbConnected && pool) await enTransaccion(rehacer);
        else await rehacer(null);
      } catch (err: any) {
        if (err.status) return res.status(err.status).json({ error: mensajeErrorPublico(err) });
        throw err;
      }
      console.log(`[Hacienda] Comprobante ${id} reintentado con clave nueva (rechazada: ${doc.clave}) por el usuario ${session.userId}.`);
      res.json(await transmitirYRecargar(id, lease));
    } catch (err: any) {
      console.error("[Hacienda] Error reintentando con clave nueva:", err?.message || err);
      res.status(err.status || (err instanceof ParametroFaltanteError ? 503 : 500)).json({ error: mensajeErrorPublico(err) });
    }
  }));

  /**
   * Revisión de un reintento con clave nueva de una Nota (dentro de la transacción, con el original
   * bloqueado): lanza un error 409 con el motivo si ya no se puede.
   */
  async function verificarReintentoNota(connection: any | null, nota: any, notaEfecto: string, lineasNota: any[]): Promise<void> {
    const falla = (mensaje: string) => Object.assign(new Error(mensaje), { status: 409 });
    let estadoOriginal: string | undefined;
    if (connection) {
      const [rows] = await connection.query("SELECT estado FROM facturas WHERE id_factura = ? AND idCompania = ? FOR UPDATE", [nota.idFacturaReferencia, nota.idCompania]);
      estadoOriginal = (rows as any[])[0]?.estado;
    } else {
      estadoOriginal = localFacturas.find(f => f.id === nota.idFacturaReferencia && f.idCompania === nota.idCompania)?.estado;
    }
    if (!estadoOriginal) throw falla("No se encontró el comprobante que referencia esta nota.");
    if (estadoOriginal === "ANULADA") throw falla("El comprobante original ya está anulado: esta nota ya no se puede reintentar.");
    if (estadoOriginal !== "ACEPTADA") throw falla(`El comprobante original está ${estadoOriginal}: esta nota ya no se puede reintentar.`);
    const hermanas = (await notasDeFactura(nota.idFacturaReferencia, connection)).filter(n => n.id !== nota.id);
    const incierta = notaEnEnvioIncierto(hermanas);
    if (incierta) throw falla(mensajeEnvioIncierto(incierta));
    if (notaEfecto === "CREDITO" || notaEfecto === "ANULACION") {
      // Esta nota está RECHAZADA, así que cantidadesAcreditadas ya no la cuenta.
      const acreditado = await cantidadesAcreditadas(nota.idFacturaReferencia, connection);
      const original = await cargarFacturaPorId(nota.idFacturaReferencia);
      const vendido = new Map<number, number>();
      for (const l of await lineasDeFactura(original)) if (l.idServicio != null) vendido.set(l.idServicio, (vendido.get(l.idServicio) || 0) + Number(l.cantidad));
      const pedido = new Map<number, { cantidad: number; detalle: string }>();
      for (const l of lineasNota) {
        if (l.idServicio == null) continue;
        const actual = pedido.get(l.idServicio);
        pedido.set(l.idServicio, { cantidad: (actual?.cantidad || 0) + Number(l.cantidad), detalle: l.detalle });
      }
      for (const [idServicio, { cantidad, detalle }] of pedido) {
        const disponible = (vendido.get(idServicio) || 0) - (acreditado.get(idServicio) || 0);
        if (cantidad > disponible + 1e-9) {
          throw falla(`"${detalle}": desde el rechazo se acreditó más de este servicio y solo quedan ${Math.max(0, disponible)} unidad(es) por acreditar. Esta nota ya no se puede reintentar; emita una nota nueva por lo que falte.`);
        }
      }
    }
  }

  // Historial de claves rechazadas de un comprobante (auditoría del reintento con clave nueva).
  app.get("/api/facturas/:id/historial-rechazos", requireAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const doc = await cargarFacturaPorId(id);
      if (!doc) return res.status(404).json({ error: "Comprobante no encontrado." });
      if (!canAccessCompany(sessionOf(req), doc.idCompania)) return res.status(403).json({ error: "No autorizado." });
      if (dbConnected && pool) {
        const [rows] = await pool.query("SELECT id, tipoDocumento, clave, consecutivo, fechaEmision, mensajeError, reemplazadaEn FROM factura_historial_rechazos WHERE id_factura = ? AND idCompania = ? ORDER BY id", [id, doc.idCompania]);
        return res.json(rows);
      }
      res.json((doc as any).historialRechazos || []);
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Envía por correo el comprobante ya emitido al receptor (el paciente o el tercero a quien se
  // facturó, con copia al paciente si se pidió): PDF, XML firmado y MensajeHacienda de Hacienda
  // cuando existen (ver enviarCorreoComprobante). Sin columna idFactura dedicada en
  // notification_logs; el consecutivo queda en el asunto/cuerpo del log.
  app.post("/api/facturas/:id/reenviar-correo", requireAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const factura = await cargarFacturaPorId(id);
      if (!factura) return res.status(404).json({ error: "Factura no encontrada." });
      if (!canAccessCompany(sessionOf(req), factura.idCompania)) {
        return res.status(403).json({ error: "No autorizado." });
      }
      res.json(await enviarCorreoComprobante(id, false));
    } catch (err: any) {
      console.error("Error reenviando comprobante por correo:", err?.message || err);
      res.status(err.status || 500).json({ error: mensajeErrorPublico(err) || "No se pudo reenviar el comprobante por correo." });
    }
  });

  // «Probar configuración» de Hacienda: verifica localmente el .p12 y su PIN (sujeto, vigencia) y
  // hace un inicio de sesión REAL en el IdP de Hacienda con el usuario ATV (solo pide un token; no
  // envía ningún comprobante). Guarda config_verificada y la fecha. Solo Administrador.
  app.post("/api/hacienda/probar-configuracion", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      if (session.rol !== "Administrador" && !isSaasAdmin(session)) {
        return res.status(403).json({ error: "Solo un usuario Administrador puede probar la configuración de Hacienda." });
      }
      // La clínica elegida en pantalla (la misma donde se guardó); sin ella, la de la sesión.
      const idCompania = req.body?.idCompania != null && String(req.body.idCompania).trim() !== ""
        ? parseInt(req.body.idCompania)
        : session.idCompania;
      if (!Number.isInteger(idCompania) || !canAccessCompany(session, idCompania)) {
        return res.status(403).json({ error: "No autorizado." });
      }
      if (esCompaniaPlataforma(idCompania)) return res.status(403).json({ error: MENSAJE_PLATAFORMA_SIN_COMPROBANTES });
      const problemas: string[] = [];
      const avisos: string[] = [];
      let certificado: any = null;
      let idp: any = null;

      const company = await fetchCompanyById(idCompania);
      if (company) problemas.push(...problemasEmisor(company));

      const cert = await cargarCertificadoEmpresa(idCompania);
      if (!cert) {
        problemas.push("No hay certificado de firma (.p12) cargado.");
      } else {
        try {
          certificado = verificarLlaveP12(cert.p12Base64, cert.pin);
          if (certificado.expirado) problemas.push(`El certificado no está vigente (válido del ${certificado.validoDesde.slice(0, 10)} al ${certificado.validoHasta.slice(0, 10)}).`);
          const cedula = limpiarIdentificacion(company?.identificacion || "");
          if (cedula && !limpiarIdentificacion(certificado.sujeto).includes(cedula)) {
            avisos.push("El sujeto del certificado no parece contener la identificación de la empresa: confirme que el .p12 es de este emisor.");
          }
        } catch (err: any) {
          problemas.push(err.message);
        }
      }

      const credenciales = await cargarCredencialesAtv(idCompania);
      if (!credenciales) {
        problemas.push("Faltan el usuario y la contraseña ATV.");
      } else if (credenciales.ambiente === "PRUEBAS_LOCAL") {
        idp = { ok: false, omitido: true, ambiente: credenciales.ambiente, mensaje: "Ambiente de pruebas locales: no se inicia sesión en Hacienda." };
      } else {
        try {
          const p = await parametrosFacturacion();
          const endpoints = await endpointsHaciendaPara(credenciales.ambiente);
          const t = await obtenerTokenHaciendaConVigencia(endpoints, credenciales.usuarioAtv, credenciales.passwordAtv, p.fetchTimeoutMs);
          cacheTokens.guardar(claveCacheToken(idCompania, credenciales.ambiente, credenciales.usuarioAtv), t);
          idp = { ok: true, ambiente: credenciales.ambiente, expiraEnSeg: t.expiraEnSeg };
        } catch (err: any) {
          const detalle = err?.name === "TimeoutError" ? "tiempo de espera agotado" : err?.message || String(err);
          idp = { ok: false, ambiente: credenciales.ambiente, mensaje: detalle };
          problemas.push(`No se pudo iniciar sesión en Hacienda con el usuario ATV (${detalle}).`);
        }
      }

      const ok = problemas.length === 0 && !!idp?.ok;
      const verificadaEn = ok ? new Date() : null;
      if (dbConnected && pool) {
        await pool.query("INSERT IGNORE INTO compania_hacienda_config (id_compania, ambiente) VALUES (?, 'PRUEBAS_LOCAL')", [idCompania]);
        await pool.query("UPDATE compania_hacienda_config SET config_verificada = ?, config_verificada_en = ? WHERE id_compania = ?", [ok ? 1 : 0, verificadaEn, idCompania]);
      } else {
        const cfg = configLocalHacienda(idCompania);
        cfg.configVerificada = ok;
        cfg.configVerificadaEn = verificadaEn ? verificadaEn.toISOString() : null;
      }
      res.json({ ok, problemas, avisos, certificado, idp, verificadaEn: verificadaEn ? verificadaEn.toISOString() : null });
    } catch (err: any) {
      res.status(err instanceof ParametroFaltanteError ? 503 : 500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // CXC (Cuentas por Cobrar) — se crean automáticamente al facturar a crédito (ver
  // POST /api/facturas) y se revierten al anular esa factura (ver POST /api/facturas/:id/anular).
  // Esta ruta solo lista + aplica abonos; no hay creación manual porque en esta app una cuenta
  // por cobrar siempre nace de una factura real, nunca de un monto suelto.
  app.get("/api/cxc", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      if (dbConnected && pool) {
        // receptorNombre/receptorIdentificacion: el Contador no carga pacientes; solo esos dos campos, misma empresa.
        const [cuentas] = await pool.query("SELECT c.*, p.nombreCompleto AS receptorNombre, p.identificacion AS receptorIdentificacion FROM cuentas_cobrar c LEFT JOIN pacientes p ON p.id_paciente = c.idPaciente AND p.idCompania = c.idCompania WHERE c.idCompania = ? ORDER BY c.fechaEmision DESC", [idCompania]);
        const [pagos] = await pool.query("SELECT * FROM cxc_pagos WHERE idCompania = ? ORDER BY fecha ASC", [idCompania]);
        const pagosPorCuenta = new Map<number, any[]>();
        for (const p of pagos as any[]) {
          if (!pagosPorCuenta.has(p.idCuentaCobrar)) pagosPorCuenta.set(p.idCuentaCobrar, []);
          pagosPorCuenta.get(p.idCuentaCobrar)!.push(p);
        }
        res.json((cuentas as any[]).map(c => ({ ...c, pagos: pagosPorCuenta.get(c.id) || [] })));
      } else {
        res.json(localCuentasCobrar
          .filter(c => c.idCompania === idCompania)
          .map(c => {
            const pac = localPatients.find(p => p.id === c.idPaciente && p.idCompania === idCompania);
            return { ...c, receptorNombre: pac?.nombreCompleto ?? null, receptorIdentificacion: pac?.identificacion ?? null, pagos: localCxcPagos.filter(p => p.idCuentaCobrar === c.id) };
          }));
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/cxc/:id/pagos", requireAuth, async (req, res) => {
    try {
      const idCuentaCobrar = parseInt(req.params.id);
      const session = sessionOf(req);
      const monto = parseFloat(req.body.monto);
      const medioPago = String(req.body.medioPago || "").trim();
      const referencia = req.body.referencia ? String(req.body.referencia).slice(0, 150) : null;
      if (!Number.isFinite(monto) || monto <= 0) {
        return res.status(400).json({ error: "El monto del abono debe ser mayor a cero." });
      }
      // El medio de pago es obligatorio y sale del catálogo de Hacienda (hacienda_catalogos), no de una lista fija.
      if (!codigoEnCatalogo(await catalogosHacienda(), "MEDIO_PAGO", medioPago)) {
        return res.status(400).json({ error: "Indique un medio de pago válido del catálogo de Hacienda." });
      }
      const hoy = fechaCR();
      const fecha = req.body.fecha == null || req.body.fecha === "" ? hoy : String(req.body.fecha).trim();
      const errorFecha = errorFechaMovimiento(fecha, hoy);
      if (errorFecha) return res.status(400).json({ error: `Fecha del abono: ${errorFecha}` });
      const registradoPor = await nombreUsuarioSesion(session);

      if (dbConnected && pool) {
        if (!(await exigirProcedimientos(res))) return;
        const connection = await pool.getConnection();
        try {
          await connection.beginTransaction();
          await fijarUsuarioAuditoria(connection, registradoPor);
          const r = primeraFila(await llamarProcedimiento(connection, "sp_cxc_registrar_pago", [session.idCompania, idCuentaCobrar, monto, medioPago, referencia, fecha, hoy, registradoPor]));
          await connection.commit();
          res.json({ id: r.id, saldoPendiente: r.saldoPendiente, estado: r.estado, pago: { id: r.idPago, fecha: r.fecha, monto: r.monto, medioPago: r.medioPago, referencia: r.referencia, registradoPor: r.registradoPor } });
        } catch (err) {
          await connection.rollback().catch(() => {});
          responderErrorProcedimiento(res, err);
        } finally {
          connection.release();
        }
      } else {
        const cuenta = localCuentasCobrar.find(c => c.id === idCuentaCobrar && c.idCompania === session.idCompania);
        if (!cuenta) return res.status(404).json({ error: "Cuenta por cobrar no encontrada." });
        if (cuenta.estado !== "PENDIENTE") {
          return res.status(400).json({ error: `Esta cuenta ya está ${cuenta.estado === "PAGADA" ? "pagada" : "anulada"}.` });
        }
        const errorDesde = errorFechaMovimiento(fecha, hoy, fechaYmd(cuenta.fechaEmision));
        if (errorDesde) return res.status(400).json({ error: `Fecha del abono: ${errorDesde}` });
        const montoNormalizado = normalizarMontoAbono(monto, cuenta.saldoPendiente);
        if (typeof montoNormalizado !== "number") return res.status(400).json({ error: montoNormalizado.error });
        cuenta.saldoPendiente = redondearMonto(cuenta.saldoPendiente - montoNormalizado);
        cuenta.estado = cuenta.saldoPendiente <= 0 ? "PAGADA" : "PENDIENTE";
        const pago: PagoCuentaCobrar = {
          id: Math.max(0, ...localCxcPagos.map(p => p.id)) + 1,
          idCompania: session.idCompania,
          idCuentaCobrar,
          fecha,
          monto: montoNormalizado,
          medioPago,
          referencia,
          registradoPor,
          creadoEn: new Date().toISOString()
        };
        localCxcPagos.push(pago);
        res.json({ id: idCuentaCobrar, saldoPendiente: cuenta.saldoPendiente, estado: cuenta.estado, pago });
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // --- Saldo a favor de los clientes ---
  // Crédito real del cliente: nace al anular una factura con abonos o con una Nota de Crédito que
  // supera lo que debía (ver aplicarAnulacion / aplicarEfectosNota). Se aplica a otra factura
  // pendiente del mismo cliente o se devuelve; ambas operaciones son solo del Administrador.

  function exigirAdministradorSaldoFavor(req: any, res: any, accion: string): boolean {
    const session = sessionOf(req);
    if (session.rol !== "Administrador" && !isSaasAdmin(session)) {
      res.status(403).json({ error: `Solo un Administrador puede ${accion}.` });
      return false;
    }
    return true;
  }

  // `creadoEn` es un instante UTC (lo escribe fn_iso_ahora() en los procedimientos): su "día" en UTC puede ser
  // el siguiente al de Costa Rica (11 p. m. CR = 05:00 UTC del día siguiente). Se entrega además el día de CR.
  const diaCRDeInstante = (instante: unknown): string => {
    const d = new Date(String(instante));
    return Number.isNaN(d.getTime()) ? String(instante ?? "").slice(0, 10) : fechaCR(d);
  };

  app.get("/api/saldos-favor", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      if (dbConnected && pool) {
        const [saldos] = await pool.query(
          `SELECT s.*, p.nombreCompleto AS clienteNombre, f.consecutivo AS consecutivoOrigen
           FROM saldos_favor_clientes s
           LEFT JOIN pacientes p ON p.id_paciente = s.idPaciente AND p.idCompania = s.idCompania
           LEFT JOIN facturas f ON f.id_factura = s.idFacturaOrigen AND f.idCompania = s.idCompania
           WHERE s.idCompania = ? ORDER BY s.id DESC`,
          [idCompania]
        );
        const [movs] = await pool.query("SELECT * FROM saldos_favor_movimientos WHERE idCompania = ? ORDER BY id ASC", [idCompania]);
        const porSaldo = new Map<number, any[]>();
        for (const m of movs as any[]) {
          if (!porSaldo.has(m.idSaldoFavor)) porSaldo.set(m.idSaldoFavor, []);
          porSaldo.get(m.idSaldoFavor)!.push({ ...m, monto: Number(m.monto) });
        }
        res.json((saldos as any[]).map(s => ({ ...s, monto: Number(s.monto), saldoDisponible: Number(s.saldoDisponible), fechaCreacion: diaCRDeInstante(s.creadoEn), movimientos: porSaldo.get(s.id) || [] })));
      } else {
        res.json(localSaldosFavor
          .filter(s => s.idCompania === idCompania)
          .sort((a, b) => b.id - a.id)
          .map(s => ({
            ...s,
            fechaCreacion: diaCRDeInstante(s.creadoEn),
            clienteNombre: localPatients.find(p => p.id === s.idPaciente && p.idCompania === idCompania)?.nombreCompleto ?? null,
            consecutivoOrigen: (localFacturas.find(f => f.id === s.idFacturaOrigen && f.idCompania === idCompania) as any)?.consecutivo ?? null,
            movimientos: localSaldosFavorMov.filter(m => m.idSaldoFavor === s.id)
          })));
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Aplica (parte de) un saldo a favor como abono de una cuenta por cobrar PENDIENTE del mismo cliente.
  app.post("/api/saldos-favor/:id/aplicar", requireAuth, async (req, res) => {
    try {
      if (!exigirAdministradorSaldoFavor(req, res, "aplicar saldos a favor")) return;
      const session = sessionOf(req);
      const idSaldo = parseInt(req.params.id);
      const idCuentaCobrar = parseInt(req.body.idCuentaCobrar);
      const monto = parseFloat(req.body.monto);
      if (!Number.isInteger(idSaldo) || !Number.isInteger(idCuentaCobrar)) {
        return res.status(400).json({ error: "Indique la cuenta por cobrar a la que se aplica el saldo a favor." });
      }
      if (!Number.isFinite(monto) || monto <= 0) {
        return res.status(400).json({ error: "El monto a aplicar debe ser mayor a cero." });
      }
      // Medio de pago con que queda registrado el abono: parámetro del sistema, validado contra el catálogo.
      const medioPago = await parametroRequerido("cxc_medio_pago_saldo_favor");
      if (!codigoEnCatalogo(await catalogosHacienda(), "MEDIO_PAGO", medioPago)) {
        throw new ParametroFaltanteError(`El parámetro «cxc_medio_pago_saldo_favor» (${medioPago}) no es un medio de pago del catálogo de Hacienda.`);
      }
      const referencia = `Saldo a favor #${idSaldo}`;
      const fecha = fechaCR();
      const registradoPor = await nombreUsuarioSesion(session);
      const ahora = new Date().toISOString();

      if (dbConnected && pool) {
        if (!(await exigirProcedimientos(res))) return;
        const connection = await pool.getConnection();
        try {
          await connection.beginTransaction();
          await fijarUsuarioAuditoria(connection, registradoPor);
          const r = primeraFila(await llamarProcedimiento(connection, "sp_saldo_favor_aplicar", [session.idCompania, idSaldo, idCuentaCobrar, monto, fecha, registradoPor]));
          await connection.commit();
          res.json({
            id: r.idSaldo, saldoDisponible: r.saldoDisponible, estado: r.estadoSaldo,
            cuenta: { id: r.idCuenta, saldoPendiente: r.saldoPendiente, estado: r.estadoCuenta },
            pago: { id: r.idPago, fecha: r.fecha, monto: r.monto, medioPago: r.medioPago, referencia: r.referencia, registradoPor: r.registradoPor },
            movimiento: { id: r.idMovimiento, tipo: "APLICACION", monto: r.monto, fecha: r.fecha, idCuentaCobrar: r.idCuenta, idPagoCxc: r.idPago }
          });
        } catch (err) {
          await connection.rollback().catch(() => {});
          responderErrorProcedimiento(res, err);
        } finally {
          connection.release();
        }
      } else {
        const saldo = localSaldosFavor.find(s => s.id === idSaldo && s.idCompania === session.idCompania);
        if (!saldo) return res.status(404).json({ error: "Saldo a favor no encontrado." });
        if (saldo.estado !== "DISPONIBLE") return res.status(400).json({ error: `Este saldo a favor ya está ${saldo.estado === "AGOTADO" ? "agotado" : "revertido"}.` });
        const cuenta = localCuentasCobrar.find(c => c.id === idCuentaCobrar && c.idCompania === session.idCompania);
        if (!cuenta) return res.status(404).json({ error: "Cuenta por cobrar no encontrada." });
        if (cuenta.estado !== "PENDIENTE") return res.status(400).json({ error: `Esta cuenta ya está ${cuenta.estado === "PAGADA" ? "pagada" : "anulada"}.` });
        if (cuenta.idPaciente !== saldo.idPaciente) return res.status(400).json({ error: "El saldo a favor solo se puede aplicar a facturas del mismo cliente." });
        const aplicado = montoAplicacionSaldoFavor(monto, saldo.saldoDisponible, cuenta.saldoPendiente);
        if (typeof aplicado !== "number") return res.status(400).json({ error: aplicado.error });
        cuenta.saldoPendiente = redondearMonto(cuenta.saldoPendiente - aplicado);
        cuenta.estado = cuenta.saldoPendiente <= 0 ? "PAGADA" : "PENDIENTE";
        saldo.saldoDisponible = redondearMonto(saldo.saldoDisponible - aplicado);
        saldo.estado = estadoSaldoFavor(saldo.saldoDisponible);
        const pago: PagoCuentaCobrar = {
          id: Math.max(0, ...localCxcPagos.map(p => p.id)) + 1, idCompania: session.idCompania, idCuentaCobrar,
          fecha, monto: aplicado, medioPago, referencia, registradoPor, creadoEn: ahora
        };
        localCxcPagos.push(pago);
        const movimiento: MovimientoSaldoFavor = {
          id: Math.max(0, ...localSaldosFavorMov.map(m => m.id)) + 1, idCompania: session.idCompania, idSaldoFavor: idSaldo, tipo: "APLICACION",
          monto: aplicado, fecha, idCuentaCobrar, idPagoCxc: pago.id, medioPago, referencia, registradoPor, creadoEn: ahora
        };
        localSaldosFavorMov.push(movimiento);
        res.json({ id: idSaldo, saldoDisponible: saldo.saldoDisponible, estado: saldo.estado, cuenta: { id: idCuentaCobrar, saldoPendiente: cuenta.saldoPendiente, estado: cuenta.estado }, pago, movimiento });
      }
    } catch (err: any) {
      res.status(err instanceof ParametroFaltanteError ? 503 : 500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Devuelve (parte de) un saldo a favor al cliente fuera del sistema (efectivo, transferencia...):
  // solo se deja registrado cuánto, cómo y cuándo.
  app.post("/api/saldos-favor/:id/devolver", requireAuth, async (req, res) => {
    try {
      if (!exigirAdministradorSaldoFavor(req, res, "registrar devoluciones de saldo a favor")) return;
      const session = sessionOf(req);
      const idSaldo = parseInt(req.params.id);
      const monto = parseFloat(req.body.monto);
      const medioPago = String(req.body.medioPago || "").trim();
      const referencia = req.body.referencia ? String(req.body.referencia).trim().slice(0, 150) : null;
      if (!Number.isInteger(idSaldo)) return res.status(400).json({ error: "Saldo a favor inválido." });
      if (!Number.isFinite(monto) || monto <= 0) {
        return res.status(400).json({ error: "El monto a devolver debe ser mayor a cero." });
      }
      if (!codigoEnCatalogo(await catalogosHacienda(), "MEDIO_PAGO", medioPago)) {
        return res.status(400).json({ error: "Indique un medio de pago válido del catálogo de Hacienda." });
      }
      const hoy = fechaCR();
      const fecha = req.body.fecha == null || req.body.fecha === "" ? hoy : String(req.body.fecha).trim();
      const errorFecha = errorFechaMovimiento(fecha, hoy);
      if (errorFecha) return res.status(400).json({ error: `Fecha de la devolución: ${errorFecha}` });
      const registradoPor = await nombreUsuarioSesion(session);
      const ahora = new Date().toISOString();

      if (dbConnected && pool) {
        if (!(await exigirProcedimientos(res))) return;
        const connection = await pool.getConnection();
        try {
          await connection.beginTransaction();
          await fijarUsuarioAuditoria(connection, registradoPor);
          const r = primeraFila(await llamarProcedimiento(connection, "sp_saldo_favor_devolver", [session.idCompania, idSaldo, monto, medioPago, referencia, fecha, hoy, registradoPor]));
          await connection.commit();
          res.json({
            id: r.idSaldo, saldoDisponible: r.saldoDisponible, estado: r.estadoSaldo,
            movimiento: { id: r.idMovimiento, tipo: "DEVOLUCION", monto: r.monto, fecha: r.fecha, medioPago: r.medioPago, referencia: r.referencia, registradoPor: r.registradoPor }
          });
        } catch (err) {
          await connection.rollback().catch(() => {});
          responderErrorProcedimiento(res, err);
        } finally {
          connection.release();
        }
      } else {
        const saldo = localSaldosFavor.find(s => s.id === idSaldo && s.idCompania === session.idCompania);
        if (!saldo) return res.status(404).json({ error: "Saldo a favor no encontrado." });
        if (saldo.estado !== "DISPONIBLE") return res.status(400).json({ error: `Este saldo a favor ya está ${saldo.estado === "AGOTADO" ? "agotado" : "revertido"}.` });
        const devuelto = montoDevolucionSaldoFavor(monto, saldo.saldoDisponible);
        if (typeof devuelto !== "number") return res.status(400).json({ error: devuelto.error });
        saldo.saldoDisponible = redondearMonto(saldo.saldoDisponible - devuelto);
        saldo.estado = estadoSaldoFavor(saldo.saldoDisponible);
        const movimiento: MovimientoSaldoFavor = {
          id: Math.max(0, ...localSaldosFavorMov.map(m => m.id)) + 1, idCompania: session.idCompania, idSaldoFavor: idSaldo, tipo: "DEVOLUCION",
          monto: devuelto, fecha, idCuentaCobrar: null, idPagoCxc: null, medioPago, referencia, registradoPor, creadoEn: ahora
        };
        localSaldosFavorMov.push(movimiento);
        res.json({ id: idSaldo, saldoDisponible: saldo.saldoDisponible, estado: saldo.estado, movimiento });
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // --- CXP (Cuentas por Pagar) ---

  app.get("/api/proveedores", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      if (dbConnected && pool) {
        const [rows] = await pool.query("SELECT * FROM proveedores WHERE idCompania = ? ORDER BY nombre ASC", [idCompania]);
        res.json(rows);
      } else {
        res.json(localProveedores.filter(p => p.idCompania === idCompania));
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/proveedores", requireAuth, async (req, res) => {
    try {
      if (!exigirAdministradorCxp(req, res, "crear o modificar proveedores")) return;
      const p = req.body;
      const idCompania = sessionOf(req).idCompania;
      if (!p.identificacion || !p.nombre) {
        return res.status(400).json({ error: "Indique identificación y nombre del proveedor." });
      }
      const problemaIdentificacion = errorIdentificacion(p.tipoIdentificacion || "02", String(p.identificacion));
      if (problemaIdentificacion) return res.status(400).json({ error: problemaIdentificacion });

      if (dbConnected && pool) {
        if (p.id) {
          const [exists] = await pool.query("SELECT id FROM proveedores WHERE id = ? AND idCompania = ?", [p.id, idCompania]);
          if ((exists as any).length > 0) {
            await pool.query(
              "UPDATE proveedores SET tipoIdentificacion = ?, identificacion = ?, nombre = ?, correo = ?, telefono = ?, direccion = ?, activo = ? WHERE id = ? AND idCompania = ?",
              [p.tipoIdentificacion || "02", p.identificacion, p.nombre, p.correo || null, p.telefono || null, p.direccion || null, p.activo === false ? 0 : 1, p.id, idCompania]
            );
            return res.json({ ...p, idCompania });
          }
        }
        const [result] = await pool.query(
          "INSERT INTO proveedores (idCompania, tipoIdentificacion, identificacion, nombre, correo, telefono, direccion, activo, creadoEn) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
          [idCompania, p.tipoIdentificacion || "02", p.identificacion, p.nombre, p.correo || null, p.telefono || null, p.direccion || null, p.activo === false ? 0 : 1, new Date().toISOString()]
        );
        res.json({ ...p, id: (result as any).insertId, idCompania });
      } else {
        if (p.id && localProveedores.some(item => item.id === p.id)) {
          localProveedores = localProveedores.map(item => item.id === p.id ? { ...p, idCompania } : item);
        } else {
          p.id = Math.max(0, ...localProveedores.map(item => item.id), 0) + 1;
          p.idCompania = idCompania;
          p.creadoEn = new Date().toISOString();
          localProveedores.push(p);
        }
        res.json(p);
      }
    } catch (err: any) {
      if (err.code === "ER_DUP_ENTRY") {
        return res.status(400).json({ error: "Ya existe un proveedor con esa identificación." });
      }
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.get("/api/cxp", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      if (dbConnected && pool) {
        const [cuentas] = await pool.query("SELECT * FROM cuentas_pagar WHERE idCompania = ? ORDER BY fechaRegistro DESC", [idCompania]);
        const [pagos] = await pool.query("SELECT * FROM cxp_pagos WHERE idCompania = ? ORDER BY fecha ASC", [idCompania]);
        const pagosPorCuenta = new Map<number, any[]>();
        for (const p of pagos as any[]) {
          if (!pagosPorCuenta.has(p.idCuentaPagar)) pagosPorCuenta.set(p.idCuentaPagar, []);
          pagosPorCuenta.get(p.idCuentaPagar)!.push(p);
        }
        const idsCuentas = (cuentas as any[]).map(c => c.id);
        const lineasPorCuenta = await fetchLineasPorCuentaPagar(idsCuentas);
        const notasPorCuenta = await fetchNotasCreditoPorCuenta(idsCuentas);
        res.json((cuentas as any[]).map(c => ({
          ...cuentaPagarDeFila(c),
          lineas: lineasPorCuenta.get(c.id) || [],
          pagos: (pagosPorCuenta.get(c.id) || []).map(pagoCxpDeFila),
          notasCredito: notasPorCuenta.get(c.id) || []
        })));
      } else {
        res.json(localCuentasPagar
          .filter(c => c.idCompania === idCompania)
          .map(c => ({
            ...c,
            claveComprobante: c.claveComprobante ?? null,
            pagos: localCxpPagos.filter(p => p.idCuentaPagar === c.id).map(p => ({ ...p, anulado: !!p.anulado })),
            notasCredito: localCxpNotasCredito.filter(n => n.idCuentaPagar === c.id)
          })));
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Registra una cuenta por pagar. Dos modos: "monto global" (esServicio=true, un gasto sin
  // renglones — alquiler, planilla, honorarios) o "detallado" (esServicio=false, líneas de
  // artículos que SÍ alimentan inventario: incrementa stock, actualiza costoUnitario al costo de
  // esta compra, y registra el movimiento — misma transacción atómica que el descuento de stock
  // en POST /api/facturas, para no desincronizar inventario si dos compras concurrentes tocan el
  // mismo artículo).
  // Plazo de pago a proveedores configurado en la empresa (Personalizar › Parámetros contables).
  async function plazoProveedoresEmpresa(idCompania: number): Promise<number | null> {
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT plazoCreditoProveedoresDias FROM companias WHERE id_compania = ?", [idCompania]);
      const v = (rows as any[])[0]?.plazoCreditoProveedoresDias;
      return v != null ? Number(v) : null;
    }
    return localCompanies.find(c => c.id === idCompania)?.plazoCreditoProveedoresDias ?? null;
  }

  // Las operaciones que crean, pagan o anulan cuentas por pagar son solo del Administrador.
  // Responde 403 y devuelve false si no lo es.
  function exigirAdministradorCxp(req: express.Request, res: express.Response, accion: string): boolean {
    const session = sessionOf(req);
    if (session.rol !== "Administrador" && !isSaasAdmin(session)) {
      res.status(403).json({ error: `Solo un Administrador puede ${accion}.` });
      return false;
    }
    return true;
  }

  // Guarda cuentas_pagar.condicionImpuesto en la misma transacción que creó la cuenta. Si la columna aún
  // no existe (docs/sql/2026-12-12-cxp-condicion-impuesto.sql sin aplicar) se omite: el resto funciona igual.
  async function guardarCondicionImpuestoCuenta(connection: any, idCompania: number, idCuentaPagar: number, condicion: string): Promise<void> {
    try {
      await connection.query("UPDATE cuentas_pagar SET condicionImpuesto = ? WHERE id = ? AND idCompania = ?", [condicion, idCuentaPagar, idCompania]);
    } catch (err: any) {
      if (err?.code !== "ER_BAD_FIELD_ERROR") throw err;
    }
  }

  // Nombre con el que queda registrado quién hizo la operación (registradoPor / anuladaPor).
  async function nombreUsuarioSesion(session: SessionPayload): Promise<string> {
    const u = await fetchUserById(session.userId);
    return String(u?.nombre || u?.usuario || `Usuario ${session.userId}`).slice(0, 100);
  }

  // ¿La fecha cae en un período del D-104 (mes) o del D-101 (año) ya cerrado? Devuelve el mensaje
  // que explica la consecuencia, o null si está abierto.
  async function periodoFiscalCerrado(idCompania: number, fecha: string): Promise<string | null> {
    const periodoMes = fecha.slice(0, 7);
    const periodoAnio = fecha.slice(0, 4);
    let tipoCerrado: "D104" | "D101" | null = null;
    if (dbConnected && pool) {
      const [rows] = await pool.query(
        "SELECT tipo FROM cierres_fiscales WHERE idCompania = ? AND ((tipo = 'D104' AND periodo = ?) OR (tipo = 'D101' AND periodo = ?))",
        [idCompania, periodoMes, periodoAnio]
      );
      const tipos = (rows as any[]).map(r => r.tipo);
      tipoCerrado = tipos.includes("D104") ? "D104" : tipos.includes("D101") ? "D101" : null;
    } else {
      const cierres = localCierresFiscales.filter(c => c.idCompania === idCompania && ((c.tipo === "D104" && c.periodo === periodoMes) || (c.tipo === "D101" && c.periodo === periodoAnio)));
      tipoCerrado = cierres.some(c => c.tipo === "D104") ? "D104" : cierres.some(c => c.tipo === "D101") ? "D101" : null;
    }
    if (!tipoCerrado) return null;
    return mensajePeriodoCerrado(tipoCerrado, tipoCerrado === "D104" ? periodoMes : periodoAnio);
  }

  // Guarda de período cerrado: sin confirmación responde 409 {requiereConfirmacion} y devuelve true
  // (el llamador debe terminar); con confirmación agrega el texto a `avisos` y devuelve false.
  async function bloqueaPeriodoCerrado(res: express.Response, idCompania: number, fecha: string, confirmado: boolean, avisos: string[]): Promise<boolean> {
    const mensaje = await periodoFiscalCerrado(idCompania, fecha);
    if (!mensaje) return false;
    if (!confirmado) {
      res.status(409).json({ error: mensaje, requiereConfirmacion: "PERIODO_CERRADO" });
      return true;
    }
    avisos.push(mensaje);
    return false;
  }

  // Categorías de activos depreciables (activos_categorias); sin BD, las del modo demostración.
  async function leerCategoriasActivo(): Promise<CategoriaActivo[]> {
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT id, nombre, tasaDepreciacionAnual, activo, orden FROM activos_categorias ORDER BY orden, id");
      return (rows as any[]).map(r => ({ id: r.id, nombre: String(r.nombre), tasaDepreciacionAnual: Number(r.tasaDepreciacionAnual), activo: !!r.activo, orden: Number(r.orden) || 0 }));
    }
    return [...localActivosCategorias].sort((a, b) => a.orden - b.orden || a.id - b.id);
  }

  app.get("/api/activos-categorias", requireAuth, async (_req, res) => {
    try {
      res.json(await leerCategoriasActivo());
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Clasificar (o dejar de clasificar) una compra como bien de capital cambia el D-101 de su año y de
  // los años en que se depreciaría. Si alguno de esos D-101 ya está cerrado exige confirmación, igual
  // que bloqueaPeriodoCerrado.
  async function bloqueaDepreciacionCerrada(res: express.Response, idCompania: number, anioDesde: number, confirmado: boolean, avisos: string[]): Promise<boolean> {
    let periodo: string | null = null;
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT MIN(periodo) AS periodo FROM cierres_fiscales WHERE idCompania = ? AND tipo = 'D101' AND periodo >= ?", [idCompania, String(anioDesde)]);
      periodo = (rows as any[])[0]?.periodo ?? null;
    } else {
      periodo = localCierresFiscales
        .filter(c => c.idCompania === idCompania && c.tipo === "D101" && Number(c.periodo) >= anioDesde)
        .map(c => c.periodo).sort()[0] ?? null;
    }
    if (!periodo) return false;
    const mensaje = `Este bien de capital afecta el D-101 del ${periodo}, que ya está cerrado. Si continúa, esa declaración quedará desactualizada y habrá que rectificarla con su contador.`;
    if (!confirmado) {
      res.status(409).json({ error: mensaje, requiereConfirmacion: "PERIODO_CERRADO" });
      return true;
    }
    avisos.push(mensaje);
    return false;
  }

  // Clasifica una cuenta por pagar (manual o importada) como bien de capital o quita la clasificación.
  app.post("/api/cxp/:id/clasificacion", requireAuth, async (req, res) => {
    try {
      if (!exigirAdministradorCxp(req, res, "clasificar cuentas por pagar como bienes de capital")) return;
      const idCompania = sessionOf(req).idCompania;
      const idCuentaPagar = parseInt(req.params.id);
      const body = req.body || {};
      const avisos: string[] = [];

      if (dbConnected && pool) {
        // Con BD: validación (categoría, fecha, cuenta anulada) y período cerrado los hace sp_cxp_clasificar_bien.
        if (!(await exigirProcedimientos(res))) return;
        const usuario = await nombreUsuarioSesion(sessionOf(req));
        const idCategoria = Number(body.idCategoriaActivo);
        const connection = await pool.getConnection();
        try {
          await connection.beginTransaction();
          await fijarUsuarioAuditoria(connection, usuario);
          const r = primeraFila(await llamarProcedimiento(connection, "sp_cxp_clasificar_bien", [
            idCompania, idCuentaPagar, body.esBienCapital ? 1 : 0, Number.isInteger(idCategoria) ? idCategoria : null,
            body.fechaInicioUso == null ? null : String(body.fechaInicioUso).trim(), body.confirmarPeriodoCerrado === true ? 1 : 0, usuario
          ]));
          await connection.commit();
          if (r.periodoDepreciacionCerrado) avisos.push(mensajeDePeriodoCerrado("BIEN", r.periodoDepreciacionCerrado));
        } catch (err) {
          await connection.rollback().catch(() => {});
          responderErrorProcedimiento(res, err);
          return;
        } finally {
          connection.release();
        }
        return res.json({ ...(await fetchCuentaPagarCompleta(idCompania, idCuentaPagar)), avisos });
      }

      const cuenta = await fetchCuentaPagarCompleta(idCompania, idCuentaPagar);
      if (!cuenta) return res.status(404).json({ error: "Cuenta por pagar no encontrada." });
      if (cuenta.estado === "ANULADA") return res.status(400).json({ error: "Una cuenta anulada no se puede clasificar." });

      const fechaRegistro = fechaYmd(cuenta.fechaRegistro);
      const clasificacion = validarClasificacionBienCapital(body, fechaRegistro, await leerCategoriasActivo());
      if ("error" in clasificacion) return res.status(400).json({ error: clasificacion.error });

      // Primer año del D-101 que cambia: el de la compra o el de inicio de uso (antes o después de editar).
      const fechasAfectadas = [fechaRegistro, clasificacion.fechaInicioUso, cuenta.esBienCapital ? cuenta.fechaInicioUso : null].filter((f): f is string => !!f);
      const anioDesde = Number(fechasAfectadas.sort()[0].slice(0, 4));
      if (await bloqueaDepreciacionCerrada(res, idCompania, anioDesde, body.confirmarPeriodoCerrado === true, avisos)) return;

      const local = localCuentasPagar.find(c => c.id === idCuentaPagar && c.idCompania === idCompania);
      if (local) {
        local.esBienCapital = clasificacion.esBienCapital;
        local.idCategoriaActivo = clasificacion.idCategoriaActivo;
        local.fechaInicioUso = clasificacion.fechaInicioUso;
      }
      res.json({ ...(await fetchCuentaPagarCompleta(idCompania, idCuentaPagar)), avisos });
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Motivo obligatorio de una anulación (5 a 255 caracteres). Devuelve el texto o el error.
  function validarMotivoAnulacion(valor: unknown): { motivo: string } | { error: string } {
    const motivo = String(valor ?? "").trim();
    if (motivo.length < 5 || motivo.length > 255) return { error: "Indique el motivo de la anulación (entre 5 y 255 caracteres)." };
    return { motivo };
  }

  app.post("/api/cxp", requireAuth, async (req, res) => {
    try {
      if (!exigirAdministradorCxp(req, res, "registrar cuentas por pagar")) return;
      const body = req.body;
      const idCompania = sessionOf(req).idCompania;
      const avisos: string[] = [];
      const idProveedor = parseInt(body.idProveedor);
      const esServicio = !!body.esServicio;
      // 0 = compra de contado (antes `|| 30` la convertía en 30 días de crédito)
      const plazoDias = body.plazoDias == null || body.plazoDias === "" ? await plazoProveedoresEmpresa(idCompania) : Number(body.plazoDias);
      if (!(Number.isInteger(plazoDias) && (plazoDias as number) >= 0)) {
        return res.status(400).json({ error: "Indique el plazo de crédito en días (0 si es de contado)." });
      }
      const notas = body.notas ? String(body.notas).slice(0, 255) : null;
      const ivaAcreditable = body.ivaAcreditable != null ? parseFloat(body.ivaAcreditable) : 0;
      if (!Number.isFinite(ivaAcreditable) || ivaAcreditable < 0) {
        return res.status(400).json({ error: "El IVA acreditable debe ser un monto válido (0 o mayor)." });
      }

      // Clave de 50 dígitos del comprobante electrónico (opcional): fija la fecha de la factura, el
      // consecutivo y de quién es; sin ella no hay crédito fiscal.
      const hoy = fechaCR();
      let claveInfo: Extract<ReturnType<typeof analizarClaveComprobante>, { ok: true }> | null = null;
      let claveComprobante: string | null = null;
      const claveTexto = body.claveComprobante == null ? "" : String(body.claveComprobante).trim();
      if (claveTexto) {
        if (!/^\d+$/.test(claveTexto)) return res.status(400).json({ error: "La clave del comprobante debe contener solo dígitos." });
        const analisis = analizarClaveComprobante(claveTexto);
        if ("error" in analisis) return res.status(400).json({ error: analisis.error });
        claveInfo = analisis;
        claveComprobante = claveTexto;
      }

      const fechaFacturaTexto = body.fechaFactura == null ? "" : String(body.fechaFactura).trim();
      if (fechaFacturaTexto) {
        const errorFecha = validarFechaNoFutura(fechaFacturaTexto, hoy);
        if (errorFecha) return res.status(400).json({ error: `Fecha de la factura: ${errorFecha}` });
        if (claveInfo && claveInfo.fecha !== fechaFacturaTexto) {
          return res.status(400).json({ error: `La fecha de la factura (${fechaFacturaTexto}) no coincide con la fecha que contiene la clave del comprobante (${claveInfo.fecha}).` });
        }
      }
      // Es la fecha fiscal de la compra (D-104/D-101); creadaEn conserva el momento real del registro.
      const fechaRegistro = fechaFacturaTexto || claveInfo?.fecha || hoy;
      const errorFechaClave = validarFechaNoFutura(fechaRegistro, hoy);
      if (errorFechaClave) return res.status(400).json({ error: `Fecha de la factura: ${errorFechaClave}` });
      const numeroFacturaProveedor = body.numeroFacturaProveedor
        ? String(body.numeroFacturaProveedor).slice(0, 100)
        : (claveInfo?.consecutivo ?? null);

      if (ivaAcreditable > 0 && claveInfo?.tipoDocumento !== "01") {
        return res.status(400).json({ error: "El IVA acreditable (crédito fiscal) solo se puede registrar con la clave de 50 dígitos de la factura electrónica del proveedor. Sin ella, registre la compra sin IVA acreditable (su IVA queda como parte del costo)." });
      }

      let proveedor: Proveedor | undefined;
      if (dbConnected && pool) {
        const [rows] = await pool.query("SELECT * FROM proveedores WHERE id = ? AND idCompania = ?", [idProveedor, idCompania]);
        proveedor = (rows as any[])[0];
      } else {
        proveedor = localProveedores.find(p => p.id === idProveedor && p.idCompania === idCompania);
      }
      if (!proveedor) return res.status(404).json({ error: "Proveedor no encontrado." });
      if (claveInfo && !claveEsDelProveedor(claveInfo, proveedor.identificacion)) {
        return res.status(400).json({ error: `La clave del comprobante fue emitida por la cédula ${claveInfo.cedulaEmisor}, que no es la del proveedor seleccionado (${proveedor.identificacion}).` });
      }

      // Bien de capital (activo depreciable): categoría válida y fecha de inicio de uso.
      const clasificacion = validarClasificacionBienCapital(body, fechaRegistro, body.esBienCapital ? await leerCategoriasActivo() : []);
      if ("error" in clasificacion) return res.status(400).json({ error: clasificacion.error });

      if (await bloqueaPeriodoCerrado(res, idCompania, fechaRegistro, body.confirmarPeriodoCerrado === true, avisos)) return;
      if (clasificacion.esBienCapital) {
        // La depreciación llega a los D-101 de los años siguientes: si alguno ya se cerró, pide confirmación.
        const primerAnio = Number([fechaRegistro, clasificacion.fechaInicioUso!].sort()[0].slice(0, 4));
        if (await bloqueaDepreciacionCerrada(res, idCompania, primerAnio, body.confirmarPeriodoCerrado === true, avisos)) return;
      }
      const fechaVencimiento = sumarDiasCR(fechaRegistro, plazoDias);

      let lineasFinal: Array<{ idServicio: number; nombre: string; cantidad: number; costoUnitario: number }> = [];
      let montoTotal: number;
      let lineasBody: Array<{ idServicio: number; cantidad: number; costoUnitario: number }> = [];

      if (esServicio) {
        montoTotal = parseFloat(body.montoTotal);
        if (!Number.isFinite(montoTotal) || montoTotal <= 0) {
          return res.status(400).json({ error: "Indique un monto total válido." });
        }
        if (ivaAcreditable > montoTotal) {
          return res.status(400).json({ error: "El IVA acreditable no puede ser mayor que el monto total de la factura." });
        }
      } else {
        lineasBody = body.lineas || [];
        if (lineasBody.length === 0) {
          return res.status(400).json({ error: "Agregue al menos un artículo, o marque esta compra como un gasto sin inventario." });
        }
        montoTotal = 0;
        for (const l of lineasBody) {
          const cantidad = parseFloat(l.cantidad as any);
          const costoUnitario = parseFloat(l.costoUnitario as any);
          if (!Number.isFinite(cantidad) || cantidad <= 0 || !Number.isFinite(costoUnitario) || costoUnitario < 0) {
            return res.status(400).json({ error: "Cada línea necesita una cantidad y un costo unitario válidos." });
          }
          montoTotal += cantidad * costoUnitario;
        }
        // Lo que se le debe al proveedor es el costo (sin IVA) MÁS el IVA de su factura — igual que
        // una compra importada desde XML, cuyo total es el TotalComprobante. Antes la deuda quedaba
        // sin el IVA, y el D-101 (que deduce montoTotal − ivaAcreditable) no podía cuadrar.
        montoTotal = Math.round((montoTotal + ivaAcreditable) * 100000) / 100000;
        if (!(montoTotal > 0)) {
          return res.status(400).json({ error: "El monto total de la compra debe ser mayor a cero." });
        }
      }

      const creadaEn = new Date().toISOString();
      // Condición de impuesto derivada: bien de capital, con IVA acreditable o sin crédito fiscal.
      const condicionImpuestoManual: CondicionImpuesto = clasificacion.esBienCapital ? "03" : ivaAcreditable > 0 ? "01" : "04";
      const mensajeCuentaDuplicada =(porClave: boolean, total: number) =>
        `${porClave ? `La factura con la clave ${claveComprobante}` : `La factura ${numeroFacturaProveedor} de ${proveedor!.nombre}`} ya está registrada como cuenta por pagar (₡${Number(total).toLocaleString("es-CR")}). No se registró de nuevo para no duplicar la deuda ni el inventario.`;

      if (dbConnected && pool) {
        // Existencias, movimientos de inventario, la cuenta por pagar y sus renglones van todos
        // en la misma transacción. Antes el inventario se confirmaba por separado y la CXP se
        // insertaba después, así que un fallo al guardarla dejaba el stock ya sumado sin ninguna
        // cuenta que lo respaldara.
        const connection = await pool.getConnection();
        try {
          await connection.beginTransaction();

          // Duplicados: la misma clave, o el mismo número de factura del mismo proveedor, en una
          // cuenta que no esté anulada. Se bloquea primero la fila del proveedor y las lecturas son
          // FOR UPDATE (en REPEATABLE READ una lectura normal no vería lo que otra transacción acaba
          // de confirmar), igual que en la importación de XML.
          await connection.query("SELECT id FROM proveedores WHERE id = ? FOR UPDATE", [idProveedor]);
          if (claveComprobante) {
            const [dupClave] = await connection.query(
              "SELECT montoTotal FROM cuentas_pagar WHERE idCompania = ? AND claveComprobante = ? AND estado != 'ANULADA' LIMIT 1 FOR UPDATE",
              [idCompania, claveComprobante]
            );
            if ((dupClave as any[]).length > 0) {
              await connection.rollback();
              return res.status(409).json({ error: mensajeCuentaDuplicada(true, (dupClave as any[])[0].montoTotal) });
            }
          }
          if (numeroFacturaProveedor) {
            const [dupNumero] = await connection.query(
              "SELECT montoTotal FROM cuentas_pagar WHERE idCompania = ? AND idProveedor = ? AND numeroFacturaProveedor = ? AND estado != 'ANULADA' LIMIT 1 FOR UPDATE",
              [idCompania, idProveedor, numeroFacturaProveedor]
            );
            if ((dupNumero as any[]).length > 0) {
              await connection.rollback();
              return res.status(409).json({ error: mensajeCuentaDuplicada(false, (dupNumero as any[])[0].montoTotal) });
            }
          }

          for (const l of lineasBody) {
            const idServicio = parseInt(l.idServicio as any);
            const cantidad = parseFloat(l.cantidad as any);
            const costoUnitario = parseFloat(l.costoUnitario as any);
            const [rows] = await connection.query("SELECT * FROM servicios WHERE id_servicio = ? AND idCompania = ? FOR UPDATE", [idServicio, idCompania]);
            const servicio = (rows as any[]).map(row => normalizeRow(row, 'id_servicio'))[0];
            if (!servicio) {
              await connection.rollback();
              return res.status(400).json({ error: `Artículo ${idServicio} no encontrado.` });
            }
            if (servicio.tipo !== "ARTICULO") {
              await connection.rollback();
              return res.status(400).json({ error: `"${servicio.nombre}" es un servicio, no un artículo — no tiene existencias que alimentar.` });
            }
            const stockResultante = (servicio.stock || 0) + cantidad;
            await connection.query("UPDATE servicios SET stock = ?, costoUnitario = ? WHERE id_servicio = ?", [stockResultante, costoUnitario, idServicio]);
            await connection.query(
              "INSERT INTO movimientos_inventario (idCompania, idServicio, tipo, cantidad, stockResultante, referencia, notas, creadoPor, creadoEn) VALUES (?, ?, 'COMPRA', ?, ?, ?, ?, ?, ?)",
              [idCompania, idServicio, cantidad, stockResultante, `Compra a ${proveedor.nombre}${numeroFacturaProveedor ? ` (${numeroFacturaProveedor})` : ""}`, notas, null, creadaEn]
            );
            lineasFinal.push({ idServicio, nombre: servicio.nombre, cantidad, costoUnitario });
          }

          const [result] = await connection.query(
            "INSERT INTO cuentas_pagar (idCompania, idProveedor, numeroFacturaProveedor, claveComprobante, esServicio, fechaRegistro, fechaVencimiento, plazoDias, montoTotal, saldoPendiente, estado, ivaAcreditable, notas, creadaEn, esBienCapital, idCategoriaActivo, fechaInicioUso) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDIENTE', ?, ?, ?, ?, ?, ?)",
            [idCompania, idProveedor, numeroFacturaProveedor, claveComprobante, esServicio ? 1 : 0, fechaRegistro, fechaVencimiento, plazoDias, montoTotal, montoTotal, ivaAcreditable, notas, creadaEn, clasificacion.esBienCapital ? 1 : 0, clasificacion.idCategoriaActivo, clasificacion.fechaInicioUso]
          );
          const idCuentaPagar = (result as any).insertId;
          await guardarCondicionImpuestoCuenta(connection, idCompania, idCuentaPagar, condicionImpuestoManual);
          await guardarLineasCuentaPagar(connection, idCuentaPagar, lineasFinal);

          await connection.commit();

          const completa = await fetchCuentaPagarCompleta(idCompania, idCuentaPagar);
          res.json({ ...completa, avisos });
        } catch (err) {
          await connection.rollback();
          throw err;
        } finally {
          connection.release();
        }
      } else {
        // Primero se valida todo (duplicados y artículos) y solo después se mueve el stock.
        const dupLocal = localCuentasPagar.find(c => c.idCompania === idCompania && c.estado !== "ANULADA" &&
          ((claveComprobante && c.claveComprobante === claveComprobante) || (numeroFacturaProveedor && c.idProveedor === idProveedor && c.numeroFacturaProveedor === numeroFacturaProveedor)));
        if (dupLocal) return res.status(409).json({ error: mensajeCuentaDuplicada(!!claveComprobante && dupLocal.claveComprobante === claveComprobante, dupLocal.montoTotal) });
        const articulosLocales: Array<{ servicio: Servicio; cantidad: number; costoUnitario: number }> = [];
        for (const l of lineasBody) {
          const idServicio = parseInt(l.idServicio as any);
          const servicio = localServicios.find(s => s.id === idServicio && s.idCompania === idCompania);
          if (!servicio) return res.status(400).json({ error: `Artículo ${idServicio} no encontrado.` });
          if (servicio.tipo !== "ARTICULO") return res.status(400).json({ error: `"${servicio.nombre}" es un servicio, no un artículo.` });
          articulosLocales.push({ servicio, cantidad: parseFloat(l.cantidad as any), costoUnitario: parseFloat(l.costoUnitario as any) });
        }
        for (const a of articulosLocales) {
          a.servicio.stock = (a.servicio.stock || 0) + a.cantidad;
          a.servicio.costoUnitario = a.costoUnitario;
          lineasFinal.push({ idServicio: a.servicio.id, nombre: a.servicio.nombre, cantidad: a.cantidad, costoUnitario: a.costoUnitario });
        }
        const nueva: any = {
          id: Math.max(0, ...localCuentasPagar.map(c => c.id), 0) + 1,
          idCompania, idProveedor, numeroFacturaProveedor, claveComprobante, esServicio, lineas: lineasFinal,
          fechaRegistro, fechaVencimiento, plazoDias, montoTotal, saldoPendiente: montoTotal, estado: "PENDIENTE", ivaAcreditable, notas,
          esBienCapital: clasificacion.esBienCapital, idCategoriaActivo: clasificacion.idCategoriaActivo, fechaInicioUso: clasificacion.fechaInicioUso,
          condicionImpuesto: condicionImpuestoManual,
          creadaEn: new Date().toISOString()
        };
        localCuentasPagar.push(nueva);
        res.json({ ...(await fetchCuentaPagarCompleta(idCompania, nueva.id)), avisos });
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/cxp/:id/pagos", requireAuth, async (req, res) => {
    try {
      if (!exigirAdministradorCxp(req, res, "registrar pagos a proveedores")) return;
      const idCuentaPagar = parseInt(req.params.id);
      const session = sessionOf(req);
      const monto = parseFloat(req.body.monto);
      const medioPago = String(req.body.medioPago || "").trim();
      const referencia = req.body.referencia ? String(req.body.referencia).slice(0, 150) : null;
      if (!Number.isFinite(monto) || monto <= 0) {
        return res.status(400).json({ error: "El monto del abono debe ser mayor a cero." });
      }
      // El medio de pago es obligatorio y sale del catálogo de Hacienda (hacienda_catalogos), no de una lista fija.
      if (!codigoEnCatalogo(await catalogosHacienda(), "MEDIO_PAGO", medioPago)) {
        return res.status(400).json({ error: "Indique un medio de pago válido del catálogo de Hacienda." });
      }
      const hoy = fechaCR();
      const fecha = req.body.fecha == null || req.body.fecha === "" ? hoy : String(req.body.fecha).trim();
      const errorFecha = validarFechaNoFutura(fecha, hoy);
      if (errorFecha) return res.status(400).json({ error: `Fecha del pago: ${errorFecha}` });
      const registradoPor = await nombreUsuarioSesion(session);

      if (dbConnected && pool) {
        if (!(await exigirProcedimientos(res))) return;
        const connection = await pool.getConnection();
        try {
          await connection.beginTransaction();
          await fijarUsuarioAuditoria(connection, registradoPor);
          const r = primeraFila(await llamarProcedimiento(connection, "sp_cxp_registrar_pago", [session.idCompania, idCuentaPagar, monto, medioPago, referencia, fecha, hoy, registradoPor]));
          await connection.commit();
          res.json({ id: r.id, saldoPendiente: r.saldoPendiente, estado: r.estado, pago: { id: r.idPago, fecha: r.fecha, monto: r.monto, medioPago: r.medioPago, referencia: r.referencia, registradoPor: r.registradoPor } });
        } catch (err) {
          await connection.rollback().catch(() => {});
          responderErrorProcedimiento(res, err);
        } finally {
          connection.release();
        }
      } else {
        const cuenta = localCuentasPagar.find(c => c.id === idCuentaPagar && c.idCompania === session.idCompania);
        if (!cuenta) return res.status(404).json({ error: "Cuenta por pagar no encontrada." });
        if (cuenta.estado !== "PENDIENTE") {
          return res.status(400).json({ error: `Esta cuenta ya está ${cuenta.estado === "PAGADA" ? "pagada" : "anulada"}.` });
        }
        if (fecha < fechaYmd(cuenta.fechaRegistro)) {
          return res.status(400).json({ error: `La fecha del pago no puede ser anterior a la fecha de la factura (${fechaYmd(cuenta.fechaRegistro)}).` });
        }
        const montoNormalizado = normalizarMontoAbono(monto, cuenta.saldoPendiente);
        if (typeof montoNormalizado !== "number") return res.status(400).json({ error: montoNormalizado.error });
        cuenta.saldoPendiente = redondearMonto(cuenta.saldoPendiente - montoNormalizado);
        cuenta.estado = cuenta.saldoPendiente <= 0 ? "PAGADA" : "PENDIENTE";
        const pago: PagoCuentaPagar = {
          id: Math.max(0, ...localCxpPagos.map(p => p.id), 0) + 1,
          idCompania: session.idCompania,
          idCuentaPagar,
          fecha,
          monto: montoNormalizado,
          medioPago,
          referencia,
          registradoPor,
          creadoEn: new Date().toISOString(),
          anulado: false
        };
        localCxpPagos.push(pago);
        res.json({ id: idCuentaPagar, saldoPendiente: cuenta.saldoPendiente, estado: cuenta.estado, pago });
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Anula una cuenta por pagar completa: devuelve del inventario lo que la compra ingresó (si no
  // alcanza el stock actual, no se anula), revierte sus abonos y la deja en saldo 0. Si la fecha de la
  // factura cae en un D-104/D-101 ya cerrado exige confirmación (body.confirmarPeriodoCerrado).
  app.post("/api/cxp/:id/anular", requireAuth, async (req, res) => {
    try {
      if (!exigirAdministradorCxp(req, res, "anular cuentas por pagar")) return;
      const session = sessionOf(req);
      const idCuentaPagar = parseInt(req.params.id);
      const validado = validarMotivoAnulacion(req.body?.motivo);
      if ("error" in validado) return res.status(400).json({ error: validado.error });
      const { motivo } = validado;
      const confirmado = req.body?.confirmarPeriodoCerrado === true;
      const avisos: string[] = [];
      const anuladaPor = await nombreUsuarioSesion(session);
      const anuladaEn = new Date().toISOString();
      const motivoPagos = `Anulación de la cuenta: ${motivo}`.slice(0, 255);
      const mensajeNoAnulable = "Esta cuenta tiene notas de crédito del proveedor aplicadas y no se puede anular desde el sistema. Comuníquese con soporte o con su contador.";

      if (dbConnected && pool) {
        if (!(await exigirProcedimientos(res))) return;
        const connection = await pool.getConnection();
        try {
          await connection.beginTransaction();
          await fijarUsuarioAuditoria(connection, anuladaPor);
          const r = primeraFila(await llamarProcedimiento(connection, "sp_cxp_anular", [session.idCompania, idCuentaPagar, motivo, confirmado ? 1 : 0, anuladaPor]));
          await connection.commit();
          if (r.periodoCerradoTipo) avisos.push(mensajeDePeriodoCerrado(r.periodoCerradoTipo, r.periodoCerradoPeriodo));
          if (Number(r.bandejaRestaurada) > 0) {
            avisos.push("El comprobante volvió a la bandeja de correo como Pendiente para que pueda importarlo de nuevo.");
          }
        } catch (err) {
          await connection.rollback().catch(() => {});
          responderErrorProcedimiento(res, err, {
            NC_APLICADAS: mensajeNoAnulable,
            STOCK: a => `No se puede anular: del artículo «${a[0]}» hay ${Number(a[1])} en existencia y esta compra ingresó ${Number(a[2])}. Parte ya se vendió o se descontó; ajuste primero el inventario.`
          });
          return;
        } finally {
          connection.release();
        }
      } else {
        const cuenta = localCuentasPagar.find(c => c.id === idCuentaPagar && c.idCompania === session.idCompania);
        if (!cuenta) return res.status(404).json({ error: "Cuenta por pagar no encontrada." });
        if (cuenta.estado === "ANULADA") return res.status(400).json({ error: "Esta cuenta ya está anulada." });
        if (localCxpNotasCredito.some(n => n.idCuentaPagar === idCuentaPagar)) return res.status(400).json({ error: mensajeNoAnulable });
        if (await bloqueaPeriodoCerrado(res, session.idCompania, cuenta.fechaRegistro, confirmado, avisos)) return;
        // Se valida todo el inventario antes de tocar nada.
        const aDevolver: Array<{ servicio: Servicio; cantidad: number; nombre: string }> = [];
        for (const l of cuenta.lineas || []) {
          const servicio = localServicios.find(s => s.id === l.idServicio && s.idCompania === session.idCompania);
          const stockActual = Number(servicio?.stock) || 0;
          if (!servicio || stockActual < l.cantidad) {
            return res.status(409).json({ error: `No se puede anular: del artículo «${l.nombre}» hay ${stockActual} en existencia y esta compra ingresó ${l.cantidad}. Parte ya se vendió o se descontó; ajuste primero el inventario.` });
          }
          aDevolver.push({ servicio, cantidad: l.cantidad, nombre: l.nombre });
        }
        for (const d of aDevolver) d.servicio.stock = (d.servicio.stock || 0) - d.cantidad;
        for (const p of localCxpPagos) {
          if (p.idCuentaPagar === idCuentaPagar && !p.anulado) {
            p.anulado = true; p.anuladoEn = anuladaEn; p.anuladoPor = anuladaPor; p.motivoAnulacion = motivoPagos;
          }
        }
        cuenta.estado = "ANULADA";
        cuenta.saldoPendiente = 0;
        cuenta.anuladaEn = anuladaEn;
        cuenta.anuladaPor = anuladaPor;
        cuenta.motivoAnulacion = motivo;
      }
      res.json({ ...(await fetchCuentaPagarCompleta(session.idCompania, idCuentaPagar)), avisos });
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Revierte un abono: deja de contar, el saldo de la cuenta sube lo que se había pagado y la cuenta
  // vuelve a PENDIENTE. El abono no se borra (queda con quién, cuándo y por qué lo anuló).
  app.post("/api/cxp/:id/pagos/:idPago/anular", requireAuth, async (req, res) => {
    try {
      if (!exigirAdministradorCxp(req, res, "anular pagos a proveedores")) return;
      const session = sessionOf(req);
      const idCuentaPagar = parseInt(req.params.id);
      const idPago = parseInt(req.params.idPago);
      const validado = validarMotivoAnulacion(req.body?.motivo);
      if ("error" in validado) return res.status(400).json({ error: validado.error });
      const { motivo } = validado;
      const anuladoPor = await nombreUsuarioSesion(session);
      const anuladoEn = new Date().toISOString();

      if (dbConnected && pool) {
        if (!(await exigirProcedimientos(res))) return;
        const connection = await pool.getConnection();
        try {
          await connection.beginTransaction();
          await fijarUsuarioAuditoria(connection, anuladoPor);
          const conjuntos = await llamarProcedimiento(connection, "sp_cxp_anular_pago", [session.idCompania, idCuentaPagar, idPago, motivo, anuladoPor]);
          await connection.commit();
          const cuenta = primeraFila(conjuntos, 0);
          res.json({ id: cuenta.id, saldoPendiente: cuenta.saldoPendiente, estado: cuenta.estado, pago: pagoCxpDeFila(primeraFila(conjuntos, 1)) });
        } catch (err) {
          await connection.rollback().catch(() => {});
          responderErrorProcedimiento(res, err);
        } finally {
          connection.release();
        }
      } else {
        const cuenta = localCuentasPagar.find(c => c.id === idCuentaPagar && c.idCompania === session.idCompania);
        if (!cuenta) return res.status(404).json({ error: "Cuenta por pagar no encontrada." });
        if (cuenta.estado === "ANULADA") return res.status(400).json({ error: "La cuenta está anulada: sus pagos ya quedaron anulados con ella." });
        const pago = localCxpPagos.find(p => p.id === idPago && p.idCuentaPagar === idCuentaPagar && p.idCompania === session.idCompania);
        if (!pago) return res.status(404).json({ error: "Pago no encontrado en esta cuenta." });
        if (pago.anulado) return res.status(400).json({ error: "Ese pago ya está anulado." });
        pago.anulado = true; pago.anuladoEn = anuladoEn; pago.anuladoPor = anuladoPor; pago.motivoAnulacion = motivo;
        cuenta.saldoPendiente = redondearMonto(cuenta.saldoPendiente + pago.monto);
        cuenta.estado = "PENDIENTE";
        res.json({ id: idCuentaPagar, saldoPendiente: cuenta.saldoPendiente, estado: "PENDIENTE", pago });
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Importa una compra directamente desde el XML de Factura/Tiquete Electrónico que entrega el
  // proveedor: matchea/crea el proveedor por identificación, y — si `alimentaInventario` — crea o
  // actualiza artículos incrementando stock, o si no, la registra como compra de servicios sin
  // tocar inventario. El IVA real de la factura (ver server/xmlProveedorParser.ts) completa
  // `ivaAcreditable` (crédito fiscal del D-104) en vez de pedírselo al usuario a mano.
  //
  // Todo —proveedor nuevo, inventario, cuenta por pagar y pago de contado— va en UNA transacción.
  // Antes el inventario se confirmaba aparte, y un fallo al guardar la CxP dejaba el stock sumado
  // sin ninguna cuenta que lo respaldara.
  app.post("/api/cxp/importar-xml", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      if (!exigirAdministradorCxp(req, res, "importar facturas de proveedores")) return;
      const xmlTexto = String(req.body.xmlTexto || "");
      if (!xmlTexto.trim()) return res.status(400).json({ error: "No se recibió contenido de XML." });
      // El mismo techo que la bandeja de correo: un comprobante pesa unos KB, no megas.
      if (Buffer.byteLength(xmlTexto, "utf8") > MAX_XML_BYTES) {
        return res.status(413).json({ error: `El archivo XML es demasiado grande (máximo ${MAX_XML_BYTES / (1024 * 1024)} MB). Un comprobante electrónico pesa unos pocos KB.` });
      }

      let parsed;
      try {
        parsed = parsearFacturaProveedorXML(xmlTexto);
      } catch (err: any) {
        return res.status(400).json({ error: mensajeErrorPublico(err) || "No se pudo leer el archivo XML." });
      }
      const esNotaCredito = parsed.tipoComprobante === "03";
      // Clasificación del IVA de la compra (por omisión '01': el comportamiento de siempre). Una nota
      // de crédito la ignora: solo rebaja una cuenta ya registrada.
      const condicionPedida = req.body.condicionImpuesto == null || req.body.condicionImpuesto === "" ? "01" : String(req.body.condicionImpuesto);
      if (!["01", "02", "03", "04"].includes(condicionPedida)) {
        return res.status(400).json({ error: "La condición de impuesto debe ser 01, 02, 03 o 04." });
      }
      const esBienCapitalPedido = !esNotaCredito && condicionPedida === "03";
      // Una nota de crédito solo rebaja una cuenta ya registrada: no mueve inventario. Un bien de
      // capital es un activo, no mercadería: tampoco alimenta el inventario.
      const alimentaInventario = !!req.body.alimentaInventario && !esNotaCredito && !esBienCapitalPedido;
      const avisos: string[] = [];
      const confirmaPeriodoCerrado = req.body.confirmarPeriodoCerrado === true;
      // Comprobante de la bandeja de correo: se marca IMPORTADA en la MISMA transacción que crea la cuenta.
      let idFacturaCorreo: number | null = null;
      if (req.body.idFacturaCorreo != null && req.body.idFacturaCorreo !== "") {
        idFacturaCorreo = parseInt(req.body.idFacturaCorreo);
        if (!Number.isInteger(idFacturaCorreo) || idFacturaCorreo <= 0) return res.status(400).json({ error: "El identificador del comprobante de la bandeja no es válido." });
      }

      const redondear = redondearMonto;
      // Recortadas una sola vez a lo que admiten las columnas (servicios.nombre /
      // cuentas_pagar_lineas.nombre VARCHAR(150), servicios.codigoBarras VARCHAR(50)), para que la
      // ruta con BD y la de memoria guarden exactamente lo mismo.
      const lineasXml = parsed.lineas.map(l => ({
        ...l,
        nombre: l.nombre.slice(0, 150),
        codigoComercial: l.codigoComercial ? l.codigoComercial.slice(0, 50) : null
      }));
      const numeroFacturaProveedor = (parsed.numeroFacturaProv || "").slice(0, 100) || null;
      const fechaRegistro = parsed.fechaEmision ? parsed.fechaEmision.slice(0, 10) : fechaCR();
      if (!esFechaYmdReal(fechaRegistro)) return res.status(400).json({ error: "El XML trae una fecha de emisión inválida." });
      const esContado = parsed.condicionVenta === "01";
      // Si el XML de crédito no trae <PlazoCredito>, se usa el plazo de proveedores de la empresa.
      const plazoDias = esContado ? 0 : Math.max(1, parsed.plazoDias || (await plazoProveedoresEmpresa(idCompania)) || 1);
      const fechaVencimiento = sumarDiasCR(fechaRegistro, plazoDias);
      const montoTotal = redondear(parsed.montoTotal);
      // Crédito fiscal (D-104): solo lo da una Factura Electrónica emitida a nombre de esta empresa.
      // Un Tiquete, o una factura a otra cédula, no lo da — su IVA es parte del costo (y entonces el
      // D-101 lo deduce entero, porque deduce montoTotal − ivaAcreditable).
      const empresa = await fetchCompanyById(idCompania);
      const cedulaEmpresa = empresa ? limpiarIdentificacion(empresa.identificacion) : "";
      // Un comprobante CON receptor que no es esta empresa no es una compra suya: no se importa nada.
      if (parsed.receptorIdentificacion && !mismaIdentificacion(parsed.receptorIdentificacion, cedulaEmpresa)) {
        return res.status(400).json({ error: `El comprobante está emitido a nombre de la cédula ${parsed.receptorIdentificacion}, no de esta empresa (${cedulaEmpresa || "sin cédula configurada"}). No se importó.` });
      }
      // Sin receptor (queda el tiquete y la factura que no lo trae) se importa, pero sin crédito fiscal.
      const motivoSinCredito = parsed.tipoComprobante === "04"
        ? "es un Tiquete Electrónico"
        : !parsed.receptorIdentificacion
          ? "la factura está a nombre de nadie (sin receptor), no de la empresa"
          : null;
      const sumaIvaLineas = redondear(lineasXml.reduce((sum, l) => sum + l.montoIva, 0));
      const ivaSugerido = motivoSinCredito ? 0 : sumaIvaLineas;
      // Condición de impuesto y IVA acreditable según lo que pidió el usuario. Sin derecho a crédito
      // (tiquete / sin receptor) un 01 o 02 se guarda como 04; un 03 sí se acepta (el activo se
      // deprecia igual) pero sin IVA acreditable.
      let condicionImpuesto: CondicionImpuesto = condicionPedida as CondicionImpuesto;
      let ivaAcreditable = ivaSugerido;
      if (!esNotaCredito) {
        if (condicionPedida === "01") {
          if (motivoSinCredito) condicionImpuesto = "04";
        } else if (condicionPedida === "02") {
          if (motivoSinCredito) {
            condicionImpuesto = "04";
          } else {
            const parcial = Number(req.body.ivaAcreditableParcial);
            if (!Number.isFinite(parcial) || !(parcial > 0) || !(parcial < ivaSugerido)) {
              return res.status(400).json({ error: `Para el crédito parcial indique un IVA acreditable mayor a 0 y menor al IVA del comprobante (₡${ivaSugerido.toLocaleString("es-CR")}).` });
            }
            ivaAcreditable = redondear(parcial);
          }
        } else if (condicionPedida === "03") {
          if (motivoSinCredito) avisos.push(`Bien de capital sin IVA acreditable: ${motivoSinCredito}. Se deprecia igual con su costo completo.`);
        }
        if (condicionImpuesto === "04") ivaAcreditable = 0;
      }
      // Bien de capital: categoría y fecha de inicio de uso obligatorias, validadas como en POST /api/cxp.
      let clasificacionBien: { esBienCapital: boolean; idCategoriaActivo: number | null; fechaInicioUso: string | null } = { esBienCapital: false, idCategoriaActivo: null, fechaInicioUso: null };
      if (esBienCapitalPedido) {
        if (req.body.fechaInicioUso == null || String(req.body.fechaInicioUso).trim() === "") {
          return res.status(400).json({ error: "Indique la fecha de inicio de uso del bien de capital." });
        }
        const validada = validarClasificacionBienCapital(
          { esBienCapital: true, idCategoriaActivo: req.body.idCategoriaActivo, fechaInicioUso: req.body.fechaInicioUso },
          fechaRegistro,
          await leerCategoriasActivo()
        );
        if ("error" in validada) return res.status(400).json({ error: validada.error });
        clasificacionBien = { esBienCapital: true, idCategoriaActivo: validada.idCategoriaActivo, fechaInicioUso: validada.fechaInicioUso };
      }
      // Cruce contra el total de impuestos del resumen (que también incluye impuestos que no son IVA):
      // se conserva la suma de las líneas, pero se avisa de la diferencia para que se revise.
      if (parsed.totalImpuesto != null && Math.abs(sumaIvaLineas - parsed.totalImpuesto) > 1) {
        avisos.push(`El IVA de las líneas (₡${sumaIvaLineas.toLocaleString("es-CR")}) no coincide con el total de impuestos del comprobante (₡${parsed.totalImpuesto.toLocaleString("es-CR")}). Se usó la suma de las líneas; revise el crédito fiscal.`);
      }
      const claveComprobante = parsed.clave;
      const avisoCreditoFiscal = motivoSinCredito ? `Sin crédito fiscal: ${motivoSinCredito}. Su IVA queda como parte del costo.` : null;
      const notas = [
        parsed.moneda !== "CRC" ? `Importada desde XML (${parsed.moneda}, tipo de cambio ${parsed.tipoCambio})` : "Importada desde XML",
        avisoCreditoFiscal
      ].filter(Boolean).join(". ").slice(0, 255);
      const creadaEn = new Date().toISOString();
      // La unidad del artículo nuevo sale del XML del proveedor: si está en el catálogo de Hacienda se
      // usa; si no, se conserva tal cual (texto corto) y se AVISA, porque al facturar ese artículo la
      // unidad se valida contra el catálogo. Nunca se cambia en silencio.
      const catalogoUnidades = alimentaInventario ? await catalogosHacienda() : [];
      const unidadPorOmisionCompra = alimentaInventario ? (await parametrosFacturacion()).unidadMercancia : "";
      const avisosUnidades: string[] = [];
      const unidadDeLineaXml = (linea: typeof lineasXml[number]): string => {
        const r = resolverUnidadProveedor(linea.unidadMedida, catalogoUnidades, unidadPorOmisionCompra);
        if (r.reemplazada) {
          avisosUnidades.push(`«${linea.nombre}»: la unidad del XML (${linea.unidadMedida ? `«${linea.unidadMedida}»` : "vacía"}) no es válida; se usó «${r.unidad}». Revísela en el artículo.`);
        } else if (!r.enCatalogo) {
          avisosUnidades.push(`«${linea.nombre}»: la unidad «${r.unidad}» del proveedor no está en el catálogo de Hacienda; se conservó tal cual. Cámbiela en el artículo antes de facturarlo.`);
        }
        return r.unidad;
      };
      const esDelProveedor = (p: Proveedor) => p.identificacion.replace(/[^0-9]/g, "") === parsed.proveedor.identificacion;
      // Costo efectivo: la base después del descuento entre la cantidad (no el precio de lista).
      const costoDe = (linea: typeof lineasXml[number]) => redondear(linea.subtotal / linea.cantidad);
      const normalizarNombre = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

      // Comprobante de la bandeja de correo: debe ser de esta empresa y seguir PENDIENTE. Se lee con
      // FOR UPDATE dentro de la transacción de la importación, y se marca IMPORTADA en ella misma.
      const validarFacturaCorreo = async (connection: any): Promise<{ status: number; error: string } | null> => {
        if (idFacturaCorreo == null) return null;
        const [filas] = await connection.query("SELECT estado FROM facturas_proveedor_correo WHERE id = ? AND idCompania = ? FOR UPDATE", [idFacturaCorreo, idCompania]);
        const fila = (filas as any[])[0];
        if (!fila) return { status: 404, error: "El comprobante no existe en la bandeja." };
        if (fila.estado !== "PENDIENTE") return { status: 409, error: "Ese comprobante ya había sido procesado." };
        return null;
      };
      const marcarFacturaCorreoImportada = async (connection: any, idCuentaPagar: number): Promise<void> => {
        if (idFacturaCorreo == null) return;
        await connection.query(
          "UPDATE facturas_proveedor_correo SET estado = 'IMPORTADA', idCuentaPagar = ?, motivoDescarte = NULL, procesadoEn = ? WHERE id = ? AND idCompania = ?",
          [idCuentaPagar, new Date().toISOString(), idFacturaCorreo, idCompania]
        );
      };

      // XML cargado a mano (no viene de la bandeja): se guarda para el reporte de IVA, en la MISMA
      // transacción que la importación. Si esa clave ya existe y sigue PENDIENTE (otro camino la registró)
      // pasa a IMPORTADA con la cuenta; si ya estaba procesada no se toca. Sin la columna `origen`
      // (docs/sql/2026-12-12-reportes-iva.sql sin aplicar) se omite: la importación sigue igual.
      const guardarXmlManual = async (connection: any, idCuentaPagar: number): Promise<void> => {
        if (idFacturaCorreo != null || !claveComprobante || !/^\d{50}$/.test(claveComprobante)) return;
        const ahora = new Date().toISOString();
        const nombreArchivo = typeof req.body.nombreArchivo === "string" ? req.body.nombreArchivo.trim().slice(0, 255) : "";
        try {
          // El orden de las asignaciones importa: estado va al final porque las anteriores lo leen.
          await connection.query(
            `INSERT INTO facturas_proveedor_correo
               (idCompania, tipoDocumento, clave, numeroConsecutivo, fechaEmision, emisorNombre, emisorIdentificacion, montoTotal,
                moneda, tipoCambio, remitente, asunto, fechaCorreo, nombreArchivo, xml, estado, idCuentaPagar, procesadoEn, creadoEn, origen)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, ?, ?, 'IMPORTADA', ?, ?, ?, 'MANUAL')
             ON DUPLICATE KEY UPDATE
               idCuentaPagar = IF(estado IN ('PENDIENTE', 'DESCARTADA'), VALUES(idCuentaPagar), idCuentaPagar),
               procesadoEn = IF(estado IN ('PENDIENTE', 'DESCARTADA'), VALUES(procesadoEn), procesadoEn),
               motivoDescarte = IF(estado IN ('PENDIENTE', 'DESCARTADA'), NULL, motivoDescarte),
               estado = IF(estado IN ('PENDIENTE', 'DESCARTADA'), 'IMPORTADA', estado)`,
            [idCompania, parsed.tipoComprobante, claveComprobante, (parsed.numeroFacturaProv || "").slice(0, 100), String(parsed.fechaEmision || "").slice(0, 50),
              (parsed.proveedor.nombre || "Proveedor sin nombre").slice(0, 150), String(parsed.proveedor.identificacion || "").slice(0, 30), parsed.montoTotal,
              String(parsed.moneda || "CRC").slice(0, 3), parsed.tipoCambio, ahora, nombreArchivo, xmlTexto, idCuentaPagar, ahora, ahora]
          );
        } catch (err: any) {
          if (err?.code !== "ER_BAD_FIELD_ERROR") throw err;
          console.warn("[CxP] No se guardó el XML importado: falta facturas_proveedor_correo.origen (aplique docs/sql/2026-12-12-reportes-iva.sql).");
        }
      };

      // --- Nota de crédito del proveedor: rebaja una cuenta por pagar ya registrada ---
      if (esNotaCredito) {
        if (!claveComprobante) return res.status(400).json({ error: "La nota de crédito no trae una clave válida de 50 dígitos." });
        // Con BD el período cerrado lo exige el procedimiento (sp_cxp_aplicar_nota_credito).
        if (!(dbConnected && pool) && await bloqueaPeriodoCerrado(res, idCompania, fechaRegistro, confirmaPeriodoCerrado, avisos)) return;
        const numeroReferencia = parsed.referencia!.numero;
        const claveReferencia = analizarClaveComprobante(numeroReferencia);
        const consecutivoOriginal = claveReferencia.ok ? claveReferencia.consecutivo : numeroReferencia;
        const montoNota = redondear(parsed.montoTotal);
        const mensajeSinProveedor = `El proveedor ${parsed.proveedor.nombre} (${parsed.proveedor.identificacion}) no está registrado. Registre primero la factura original ${consecutivoOriginal}.`;
        const mensajeSinFactura = `Registre primero la factura original ${consecutivoOriginal}: la nota de crédito la rebaja y no está registrada como cuenta por pagar.`;
        const mensajeNotaDuplicada = `La nota de crédito ${parsed.numeroFacturaProv || claveComprobante} ya está registrada. No se aplicó de nuevo.`;
        const mensajeFacturaAnulada = "La factura original está anulada: no se puede aplicarle una nota de crédito.";
        const mensajeOtroProveedor = "La factura original pertenece a otro proveedor distinto del emisor de la nota de crédito.";
        let idCuentaNc = 0;
        let proveedorNc: Proveedor | undefined;
        const avisosNota = (aplicada: { saldoAFavor: number }) => {
          avisos.push("Si la nota corresponde a mercadería devuelta, ajuste el inventario: la nota de crédito no lo modifica.");
          if (aplicada.saldoAFavor > 0) avisos.push(`La nota supera el saldo pendiente: ₡${aplicada.saldoAFavor.toLocaleString("es-CR")} ya se habían pagado al proveedor y quedan como saldo a favor.`);
        };

        if (dbConnected && pool) {
          if (!(await exigirProcedimientos(res))) return;
          const usuarioNc = await nombreUsuarioSesion(sessionOf(req));
          const connection = await pool.getConnection();
          try {
            await connection.beginTransaction();
            await fijarUsuarioAuditoria(connection, usuarioNc);
            const r = primeraFila(await llamarProcedimiento(connection, "sp_cxp_aplicar_nota_credito", [
              idCompania, idFacturaCorreo, parsed.proveedor.identificacion, numeroReferencia, consecutivoOriginal, claveComprobante,
              numeroFacturaProveedor, fechaRegistro, montoNota, sumaIvaLineas, confirmaPeriodoCerrado ? 1 : 0, usuarioNc
            ]));
            await guardarXmlManual(connection, r.idCuentaPagar);
            await connection.commit();
            idCuentaNc = r.idCuentaPagar;
            if (r.periodoCerradoTipo) avisos.push(mensajeDePeriodoCerrado(r.periodoCerradoTipo, r.periodoCerradoPeriodo));
            avisosNota({ saldoAFavor: Number(r.saldoAFavor) });
            const [provRows] = await connection.query("SELECT * FROM proveedores WHERE id = ? AND idCompania = ?", [r.idProveedor, idCompania]);
            proveedorNc = (provRows as Proveedor[])[0];
          } catch (err: any) {
            await connection.rollback().catch(() => {});
            if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ error: mensajeNotaDuplicada });
            responderErrorProcedimiento(res, err, { SIN_PROVEEDOR: mensajeSinProveedor, SIN_FACTURA: mensajeSinFactura, NOTA_DUPLICADA: mensajeNotaDuplicada });
            return;
          } finally {
            connection.release();
          }
        } else {
          proveedorNc = localProveedores.find(p => p.idCompania === idCompania && esDelProveedor(p));
          if (!proveedorNc) return res.status(400).json({ error: mensajeSinProveedor });
          const delCompania = localCuentasPagar.filter(c => c.idCompania === idCompania);
          const preferirVigente = (a: typeof delCompania[number][]) => a.find(c => c.estado !== "ANULADA") ?? a[0];
          const cuenta = preferirVigente(delCompania.filter(c => c.claveComprobante === numeroReferencia))
            ?? preferirVigente(delCompania.filter(c => c.idProveedor === proveedorNc!.id && c.numeroFacturaProveedor === consecutivoOriginal));
          if (!cuenta) return res.status(404).json({ error: mensajeSinFactura });
          if (cuenta.idProveedor !== proveedorNc.id) return res.status(400).json({ error: mensajeOtroProveedor });
          if (cuenta.estado === "ANULADA") return res.status(400).json({ error: mensajeFacturaAnulada });
          if (localCxpNotasCredito.some(n => n.idCompania === idCompania && n.claveComprobante === claveComprobante)) return res.status(409).json({ error: mensajeNotaDuplicada });
          const ivaNota = (cuenta.ivaAcreditable || 0) > 0 ? sumaIvaLineas : 0;
          const aplicada = aplicarNotaCredito(cuenta.saldoPendiente, montoNota);
          cuenta.saldoPendiente = aplicada.nuevoSaldo;
          cuenta.estado = aplicada.nuevoSaldo <= 0 ? "PAGADA" : "PENDIENTE";
          localCxpNotasCredito.push({
            id: Math.max(0, ...localCxpNotasCredito.map(n => n.id), 0) + 1, idCompania, idCuentaPagar: cuenta.id, claveComprobante,
            numeroComprobante: numeroFacturaProveedor, fecha: fechaRegistro, montoTotal: montoNota, ivaAcreditable: ivaNota,
            montoAplicado: aplicada.montoAplicado, saldoAFavor: aplicada.saldoAFavor, creadaEn
          });
          idCuentaNc = cuenta.id;
          avisosNota(aplicada);
        }

        const cxpNota = await fetchCuentaPagarCompleta(idCompania, idCuentaNc);
        const notaCredito = cxpNota?.notasCredito?.find(n => n.claveComprobante === claveComprobante) ?? null;
        return res.json({ tipo: "NOTA_CREDITO", cxp: cxpNota, notaCredito, proveedor: proveedorNc, avisos });
      }

      // El artículo que corresponde a una línea del XML. Por código comercial primero; sin él, por
      // CABYS + misma descripción. Antes era solo por CABYS, que es la categoría tributaria y NO es
      // único por producto: dos artículos distintos con el mismo CABYS (dos medicamentos, dos tipos
      // de guante) terminaban fusionados en uno solo con el stock de ambos. El código comercial suele
      // ser el SKU interno del proveedor ("100", "001"), que se repite entre proveedores, así que
      // también se exige el mismo CABYS para no fusionar productos de proveedores distintos.
      const buscarArticulo = (articulos: any[], linea: typeof lineasXml[number]) => {
        if (linea.codigoComercial) {
          const porCodigo = articulos.find(a => a.codigoBarras && a.codigoBarras === linea.codigoComercial && a.codigoCabys === linea.codigoCabys);
          if (porCodigo) return porCodigo;
        }
        return articulos.find(a => a.codigoCabys === linea.codigoCabys && normalizarNombre(a.nombre || "") === normalizarNombre(linea.nombre));
      };
      const mensajeDuplicada = (proveedorNombre: string, total: number) =>
        `La factura ${numeroFacturaProveedor || claveComprobante} de ${proveedorNombre} ya está registrada como cuenta por pagar (₡${Number(total).toLocaleString("es-CR")}). No se importó de nuevo para no duplicar el inventario ni la deuda.`;

      // Una factura de contado nace ya pagada: el medio de pago es el del XML si está en el catálogo
      // MEDIO_PAGO; si no, el primero del catálogo (por su orden), y se avisa cuál se asumió.
      let medioPagoContado = "";
      if (esContado) {
        const catalogoMedios = await catalogosHacienda();
        const mediosValidos = codigosDe(catalogoMedios, "MEDIO_PAGO");
        if (parsed.medioPago && mediosValidos.includes(parsed.medioPago)) {
          medioPagoContado = parsed.medioPago;
        } else {
          if (mediosValidos.length === 0) throw new ParametroFaltanteError("El catálogo MEDIO_PAGO de hacienda_catalogos está vacío.");
          medioPagoContado = mediosValidos[0];
          const descripcion = catalogoMedios.find(e => e.tipo === "MEDIO_PAGO" && e.codigo === medioPagoContado)?.descripcion ?? medioPagoContado;
          avisos.push(`Compra de contado: ${parsed.medioPago ? `el medio de pago del XML (${parsed.medioPago}) no está en el catálogo` : "el XML no indica el medio de pago"}; se registró el pago con «${descripcion}» (${medioPagoContado}). Corríjalo si fue otro.`);
        }
      }
      const registradoPorImportacion = esContado ? await nombreUsuarioSesion(sessionOf(req)) : null;

      if (await bloqueaPeriodoCerrado(res, idCompania, fechaRegistro, confirmaPeriodoCerrado, avisos)) return;
      if (clasificacionBien.esBienCapital) {
        // La depreciación llega a los D-101 de los años siguientes: si alguno ya se cerró, pide confirmación.
        const primerAnio = Number([fechaRegistro, clasificacionBien.fechaInicioUso!].sort()[0].slice(0, 4));
        if (await bloqueaDepreciacionCerrada(res, idCompania, primerAnio, confirmaPeriodoCerrado, avisos)) return;
      }

      let proveedor: Proveedor | undefined;
      const lineasFinal: Array<{ idServicio: number; nombre: string; cantidad: number; costoUnitario: number }> = [];
      let cxpCreada: CuentaPagar;

      if (dbConnected && pool) {
        const connection = await pool.getConnection();
        try {
          await connection.beginTransaction();
          const errorCorreo = await validarFacturaCorreo(connection);
          if (errorCorreo) {
            await connection.rollback();
            return res.status(errorCorreo.status).json({ error: errorCorreo.error });
          }

          // 1. Proveedor por identificación (dentro de esta empresa). Se bloquea su fila para que dos
          // importaciones simultáneas del mismo XML no pasen las dos el chequeo de duplicado.
          const [provRows] = await connection.query("SELECT * FROM proveedores WHERE idCompania = ?", [idCompania]);
          proveedor = (provRows as Proveedor[]).find(esDelProveedor);
          if (proveedor) {
            await connection.query("SELECT id FROM proveedores WHERE id = ? FOR UPDATE", [proveedor.id]);
            if (claveComprobante) {
              const [dupClave] = await connection.query(
                "SELECT montoTotal FROM cuentas_pagar WHERE idCompania = ? AND claveComprobante = ? AND estado != 'ANULADA' LIMIT 1 FOR UPDATE",
                [idCompania, claveComprobante]
              );
              if ((dupClave as any[]).length > 0) {
                await connection.rollback();
                return res.status(409).json({ error: mensajeDuplicada(proveedor.nombre, (dupClave as any[])[0].montoTotal) });
              }
            }
            // 2. ¿Ya está registrada? La misma factura puede llegar dos veces o haberse tecleado a
            // mano antes; importarla otra vez sumaría el stock, la deuda y el IVA acreditable de nuevo.
            // Lectura con FOR UPDATE a propósito: en REPEATABLE READ una lectura normal ve la foto
            // tomada al inicio de la transacción, así que la segunda de dos importaciones simultáneas
            // no vería la cuenta que la primera acaba de confirmar y la duplicaría.
            if (numeroFacturaProveedor) {
              const [dup] = await connection.query(
                "SELECT montoTotal FROM cuentas_pagar WHERE idCompania = ? AND idProveedor = ? AND numeroFacturaProveedor = ? AND estado != 'ANULADA' LIMIT 1 FOR UPDATE",
                [idCompania, proveedor.id, numeroFacturaProveedor]
              );
              if ((dup as any[]).length > 0) {
                await connection.rollback();
                return res.status(409).json({ error: mensajeDuplicada(proveedor.nombre, (dup as any[])[0].montoTotal) });
              }
            }
          } else {
            const [result] = await connection.query(
              "INSERT INTO proveedores (idCompania, tipoIdentificacion, identificacion, nombre, correo, telefono, direccion, activo, creadoEn) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)",
              [idCompania, parsed.proveedor.tipoIdentificacion, parsed.proveedor.identificacion, parsed.proveedor.nombre, parsed.proveedor.correo, parsed.proveedor.telefono, parsed.proveedor.direccion, creadaEn]
            );
            proveedor = { id: (result as any).insertId, idCompania, tipoIdentificacion: parsed.proveedor.tipoIdentificacion, identificacion: parsed.proveedor.identificacion, nombre: parsed.proveedor.nombre, correo: parsed.proveedor.correo, telefono: parsed.proveedor.telefono, direccion: parsed.proveedor.direccion, activo: true, creadoEn: creadaEn };
          }

          // 3. Inventario: crear/actualizar artículos e incrementar stock.
          if (alimentaInventario) {
            const [servRows] = await connection.query("SELECT * FROM servicios WHERE idCompania = ? AND tipo = 'ARTICULO' FOR UPDATE", [idCompania]);
            const articulos = (servRows as any[]).map(row => normalizeRow(row, 'id_servicio'));
            for (const linea of lineasXml) {
              const costo = costoDe(linea);
              const existente = buscarArticulo(articulos, linea);
              let idServicio: number;
              let stockResultante: number;
              if (existente) {
                idServicio = existente.id;
                stockResultante = (Number(existente.stock) || 0) + linea.cantidad;
                existente.stock = stockResultante;
                await connection.query("UPDATE servicios SET stock = ?, costoUnitario = ? WHERE id_servicio = ?", [stockResultante, costo, idServicio]);
              } else {
                const unidadMedida = unidadDeLineaXml(linea);
                const [result] = await connection.query(
                  "INSERT INTO servicios (idCompania, nombre, precio, porcentajeIva, duracionMinutos, codigoCabys, unidadMedida, activo, tipo, stock, stockMinimo, costoUnitario, codigoBarras) VALUES (?, ?, ?, ?, 0, ?, ?, 1, 'ARTICULO', ?, 0, ?, ?)",
                  [idCompania, linea.nombre, costo, linea.porcentajeIva, linea.codigoCabys, unidadMedida, linea.cantidad, costo, linea.codigoComercial]
                );
                idServicio = (result as any).insertId;
                stockResultante = linea.cantidad;
                // Una segunda línea del mismo artículo en este mismo XML lo encuentra en vez de duplicarlo.
                articulos.push({ id: idServicio, nombre: linea.nombre, codigoCabys: linea.codigoCabys, codigoBarras: linea.codigoComercial, stock: stockResultante });
              }
              await connection.query(
                "INSERT INTO movimientos_inventario (idCompania, idServicio, tipo, cantidad, stockResultante, referencia, notas, creadoPor, creadoEn) VALUES (?, ?, 'COMPRA', ?, ?, ?, ?, ?, ?)",
                [idCompania, idServicio, linea.cantidad, stockResultante, `Importado de XML — Factura proveedor ${numeroFacturaProveedor || ""}`, null, null, creadaEn]
              );
              lineasFinal.push({ idServicio, nombre: linea.nombre, cantidad: linea.cantidad, costoUnitario: costo });
            }
          }

          // 4. La cuenta por pagar — ya Pagada si la venta fue de contado (para no perder el
          // historial de compras), Pendiente con el plazo indicado si fue a crédito.
          const [result] = await connection.query(
            "INSERT INTO cuentas_pagar (idCompania, idProveedor, numeroFacturaProveedor, claveComprobante, esServicio, fechaRegistro, fechaVencimiento, plazoDias, montoTotal, saldoPendiente, estado, ivaAcreditable, notas, creadaEn, esBienCapital, idCategoriaActivo, fechaInicioUso) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [idCompania, proveedor.id, numeroFacturaProveedor, claveComprobante, alimentaInventario ? 0 : 1, fechaRegistro, fechaVencimiento, plazoDias, montoTotal, esContado ? 0 : montoTotal, esContado ? "PAGADA" : "PENDIENTE", ivaAcreditable, notas, creadaEn,
              clasificacionBien.esBienCapital ? 1 : 0, clasificacionBien.idCategoriaActivo, clasificacionBien.fechaInicioUso]
          );
          const idCuentaPagar = (result as any).insertId;
          await guardarCondicionImpuestoCuenta(connection, idCompania, idCuentaPagar, condicionImpuesto);
          await guardarLineasCuentaPagar(connection, idCuentaPagar, lineasFinal);

          if (esContado) {
            await connection.query(
              "INSERT INTO cxp_pagos (idCompania, idCuentaPagar, fecha, monto, medioPago, referencia, registradoPor, creadoEn) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)",
              [idCompania, idCuentaPagar, fechaRegistro, montoTotal, medioPagoContado, registradoPorImportacion, creadaEn]
            );
          }
          await marcarFacturaCorreoImportada(connection, idCuentaPagar);
          await guardarXmlManual(connection, idCuentaPagar);
          await connection.commit();

          cxpCreada = (await fetchCuentaPagarCompleta(idCompania, idCuentaPagar))!;
        } catch (err: any) {
          await connection.rollback();
          if (err.code === "ER_DUP_ENTRY") {
            return res.status(409).json({ error: "Otro usuario registró este proveedor al mismo tiempo. Vuelva a importar el archivo." });
          }
          throw err;
        } finally {
          connection.release();
        }
      } else {
        proveedor = localProveedores.find(p => p.idCompania === idCompania && esDelProveedor(p));
        if (proveedor) {
          const dup = localCuentasPagar.find(c => c.idCompania === idCompania && c.estado !== "ANULADA" &&
            ((claveComprobante && c.claveComprobante === claveComprobante) ||
              (numeroFacturaProveedor && c.idProveedor === proveedor!.id && c.numeroFacturaProveedor === numeroFacturaProveedor)));
          if (dup) return res.status(409).json({ error: mensajeDuplicada(proveedor.nombre, dup.montoTotal) });
        }
        if (!proveedor) {
          proveedor = {
            id: Math.max(0, ...localProveedores.map(p => p.id), 0) + 1, idCompania,
            tipoIdentificacion: parsed.proveedor.tipoIdentificacion, identificacion: parsed.proveedor.identificacion, nombre: parsed.proveedor.nombre,
            correo: parsed.proveedor.correo, telefono: parsed.proveedor.telefono, direccion: parsed.proveedor.direccion, activo: true, creadoEn: creadaEn
          };
          localProveedores.push(proveedor);
        }
        if (alimentaInventario) {
          const articulos = localServicios.filter(s => s.idCompania === idCompania && s.tipo === "ARTICULO");
          for (const linea of lineasXml) {
            const costo = costoDe(linea);
            const existente: any = buscarArticulo(articulos, linea);
            if (existente) {
              existente.stock = (existente.stock || 0) + linea.cantidad;
              existente.costoUnitario = costo;
              lineasFinal.push({ idServicio: existente.id, nombre: linea.nombre, cantidad: linea.cantidad, costoUnitario: costo });
            } else {
              const nuevo: any = {
                id: Math.max(0, ...localServicios.map(s => s.id), 0) + 1, idCompania, nombre: linea.nombre, precio: costo,
                porcentajeIva: linea.porcentajeIva, duracionMinutos: 0, codigoCabys: linea.codigoCabys,
                unidadMedida: unidadDeLineaXml(linea),
                activo: true, tipo: "ARTICULO", stock: linea.cantidad, stockMinimo: 0, costoUnitario: costo, codigoBarras: linea.codigoComercial
              };
              localServicios.push(nuevo);
              articulos.push(nuevo);
              lineasFinal.push({ idServicio: nuevo.id, nombre: nuevo.nombre, cantidad: linea.cantidad, costoUnitario: costo });
            }
          }
        }
        const nueva: any = {
          id: Math.max(0, ...localCuentasPagar.map(c => c.id), 0) + 1, idCompania, idProveedor: proveedor.id, numeroFacturaProveedor, claveComprobante,
          esServicio: !alimentaInventario, lineas: lineasFinal, fechaRegistro, fechaVencimiento, plazoDias, montoTotal,
          saldoPendiente: esContado ? 0 : montoTotal, estado: esContado ? "PAGADA" : "PENDIENTE", ivaAcreditable, notas, creadaEn,
          esBienCapital: clasificacionBien.esBienCapital, idCategoriaActivo: clasificacionBien.idCategoriaActivo, fechaInicioUso: clasificacionBien.fechaInicioUso,
          condicionImpuesto
        };
        localCuentasPagar.push(nueva);
        if (esContado) {
          localCxpPagos.push({ id: Math.max(0, ...localCxpPagos.map(p => p.id), 0) + 1, idCompania, idCuentaPagar: nueva.id, fecha: fechaRegistro, monto: montoTotal, medioPago: medioPagoContado, referencia: null, registradoPor: registradoPorImportacion, creadoEn: creadaEn, anulado: false });
        }
        cxpCreada = (await fetchCuentaPagarCompleta(idCompania, nueva.id))!;
      }

      res.json({ tipo: "FACTURA", cxp: cxpCreada, proveedor, articulosAfectados: lineasFinal.length, avisoCreditoFiscal, avisosUnidades, avisos });
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // 5b. Reportes Fiscales D-104 (IVA mensual) / D-101 (Renta anual)

  // Qué facturas existen ante Hacienda: las ACEPTADAS, y las ANULADAS que Hacienda sí había aceptado
  // — esas cuentan como venta y su Nota de Crédito la resta por separado en su propio período. Una
  // factura ANULADA sin ninguna Nota de Crédito que la referencie se anuló localmente porque Hacienda
  // nunca la aceptó (ver POST /api/facturas/:id/anular): declararla sería declarar una venta que
  // fiscalmente no existe, sin nada que la compense.
  // Además, solo cuenta lo emitido en PRODUCCIÓN (filtro aparte en cada consulta): lo de SANDBOX son
  // pruebas sin efecto fiscal y antes se sumaba a la declaración.
  const SQL_FACTURA_DECLARABLE = "(f.estado = 'ACEPTADA' OR (f.estado = 'ANULADA' AND EXISTS (SELECT 1 FROM facturas nc WHERE nc.idCompania = f.idCompania AND nc.idFacturaReferencia = f.id_factura AND nc.tipoDocumento = '03')))";
  const esFacturaDeclarableLocal = (f: Factura) =>
    f.estado === "ACEPTADA" || (f.estado === "ANULADA" && localFacturas.some(nc => nc.idFacturaReferencia === f.id && nc.tipoDocumento === "03"));

  // Comprobantes de PRODUCCIÓN del período que Hacienda todavía no resolvió (ENVIADA, o ERROR que
  // pudo haberle llegado). Si se cierra así, uno que después quede aceptado nunca se declara en su
  // período; por eso el cierre los muestra y pide confirmación explícita.
  async function comprobantesSinResolver(idCompania: number, prefijoPeriodo: string): Promise<Array<{ consecutivo: string; tipoDocumento: string; estado: string }>> {
    if (dbConnected && pool) {
      const [rows] = await pool.query(
        "SELECT consecutivo, tipoDocumento, estado FROM facturas WHERE idCompania = ? AND ambiente = 'PRODUCCION' AND fechaEmision LIKE ? AND estado IN ('PENDIENTE', 'ENVIADA', 'ERROR', 'FIRMADA') ORDER BY fechaEmision",
        [idCompania, `${prefijoPeriodo}%`]
      );
      return rows as any[];
    }
    return localFacturas
      .filter(f => f.idCompania === idCompania && f.ambiente === "PRODUCCION" && f.fechaEmision.startsWith(prefijoPeriodo) && ["ENVIADA", "ERROR", "FIRMADA"].includes(f.estado))
      .map(f => ({ consecutivo: f.consecutivo, tipoDocumento: f.tipoDocumento, estado: f.estado }));
  }

  function mensajePendientesCierre(pendientes: Array<{ consecutivo: string; estado: string }>): string {
    return `Hay ${pendientes.length} comprobante(s) del período que Hacienda todavía no resolvió (${pendientes.slice(0, 5).map(p => `${p.consecutivo} ${p.estado}`).join(", ")}${pendientes.length > 5 ? "…" : ""}). Verifique su estado antes de cerrar: si alguno queda aceptado después del cierre, no se habrá declarado.`;
  }

  // Catálogo CODIGO_TARIFA_IVA (descripción + tarifa) para las filas del D-104. Incluye los códigos
  // inactivos: una venta ya emitida con ese código debe seguir apareciendo con su descripción.
  async function tarifasIvaCatalogo(): Promise<EntradaCatalogo[]> {
    if (!dbConnected || !pool) return CATALOGOS_SIN_BD.filter(e => e.tipo === "CODIGO_TARIFA_IVA");
    try {
      const [rows] = await pool.query("SELECT tipo, codigo, descripcion, orden, tarifa FROM hacienda_catalogos WHERE tipo = 'CODIGO_TARIFA_IVA' ORDER BY orden, codigo");
      return (rows as any[]).map(r => ({ tipo: "CODIGO_TARIFA_IVA" as TipoCatalogo, codigo: String(r.codigo), descripcion: String(r.descripcion), orden: Number(r.orden) || 0, tarifa: r.tarifa == null ? null : Number(r.tarifa) }));
    } catch (err: any) {
      throw new ParametroFaltanteError(`No se pudo leer el catálogo de tarifas de IVA (hacienda_catalogos.tarifa): aplique docs/sql/2026-12-03-d104-tarifas-iva.sql. (${err?.code || err?.message})`);
    }
  }

  async function obtenerDatosD104(idCompania: number, periodo: string) {
    const catalogoTarifas = await tarifasIvaCatalogo();
    if (dbConnected && pool) {
      const [companyRows] = await pool.query("SELECT * FROM companias WHERE id_compania = ?", [idCompania]);
      const company: Company | undefined = (companyRows as any[]).map(row => normalizeRow(row, 'id_compania'))[0];
      if (!company) return null;

      const [facturaRows] = await pool.query(
        `SELECT f.id_factura FROM facturas f WHERE f.idCompania = ? AND f.tipoDocumento IN ('01', '04') AND f.fechaEmision LIKE ? AND f.ambiente = 'PRODUCCION' AND ${SQL_FACTURA_DECLARABLE}`,
        [idCompania, `${periodo}%`]
      );
      const [ncRows] = await pool.query(
        "SELECT id_factura FROM facturas WHERE idCompania = ? AND tipoDocumento = '03' AND fechaEmision LIKE ? AND ambiente = 'PRODUCCION' AND estado = 'ACEPTADA'",
        [idCompania, `${periodo}%`]
      );
      // Nota de Débito: no hay flujo de anulación para ella (a diferencia de la factura, que
      // puede quedar ANULADA y seguir contando en D-104 porque la Nota de Crédito ya la neteó) —
      // solo se declara cuando Hacienda la aceptó.
      const [ndRows] = await pool.query(
        "SELECT id_factura FROM facturas WHERE idCompania = ? AND tipoDocumento = '02' AND fechaEmision LIKE ? AND ambiente = 'PRODUCCION' AND estado = 'ACEPTADA'",
        [idCompania, `${periodo}%`]
      );
      const idsFacturaYNotas = [...(facturaRows as any[]).map(r => r.id_factura), ...(ncRows as any[]).map(r => r.id_factura), ...(ndRows as any[]).map(r => r.id_factura)];
      const lineasPorFactura = await fetchLineasPorFactura(idsFacturaYNotas);
      const facturasMes = (facturaRows as any[]).map(r => ({ ...r, lineas: lineasPorFactura.get(r.id_factura) || [] }));
      const notasCreditoMes = (ncRows as any[]).map(r => ({ ...r, lineas: lineasPorFactura.get(r.id_factura) || [] }));
      const notasDebitoMes = (ndRows as any[]).map(r => ({ ...r, lineas: lineasPorFactura.get(r.id_factura) || [] }));

      const [cxpRows] = await pool.query(
        "SELECT COALESCE(SUM(ivaAcreditable), 0) AS total FROM cuentas_pagar WHERE idCompania = ? AND fechaRegistro LIKE ? AND estado != 'ANULADA'",
        [idCompania, `${periodo}%`]
      );
      // Las notas de crédito del proveedor restan su IVA del crédito fiscal del mes en que se EMITIERON
      // (no del mes de la factura que corrigen); si la factura se anuló, su nota ya no cuenta.
      const [ncCxpRows] = await pool.query(
        `SELECT COALESCE(SUM(nc.ivaAcreditable), 0) AS total FROM cxp_notas_credito nc
           JOIN cuentas_pagar c ON c.id = nc.idCuentaPagar
          WHERE nc.idCompania = ? AND DATE_FORMAT(nc.fecha, '%Y-%m') = ? AND c.estado != 'ANULADA'`,
        [idCompania, periodo]
      );
      const creditoFiscal = creditoFiscalNeto(Number((cxpRows as any[])[0]?.total) || 0, Number((ncCxpRows as any[])[0]?.total) || 0);

      const [cierreRows] = await pool.query("SELECT * FROM cierres_fiscales WHERE idCompania = ? AND tipo = 'D104' AND periodo = ?", [idCompania, periodo]);
      const cierre = (cierreRows as any[])[0];

      return { company, facturasMes, notasCreditoMes, notasDebitoMes, creditoFiscal, catalogoTarifas, yaCerrado: !!cierre, fechaCierre: cierre ? cierre.creadoEn : null };
    } else {
      const company = localCompanies.find(c => c.id === idCompania);
      if (!company) return null;
      const facturasMes = localFacturas.filter(f => f.idCompania === idCompania && (f.tipoDocumento === "01" || f.tipoDocumento === "04") && f.fechaEmision.startsWith(periodo) && f.ambiente === "PRODUCCION" && esFacturaDeclarableLocal(f));
      const notasCreditoMes = localFacturas.filter(f => f.idCompania === idCompania && f.tipoDocumento === "03" && f.fechaEmision.startsWith(periodo) && f.ambiente === "PRODUCCION" && f.estado === "ACEPTADA");
      const notasDebitoMes = localFacturas.filter(f => f.idCompania === idCompania && f.tipoDocumento === "02" && f.fechaEmision.startsWith(periodo) && f.ambiente === "PRODUCCION" && f.estado === "ACEPTADA");
      const cuentasVigentes = new Set(localCuentasPagar.filter(c => c.idCompania === idCompania && c.estado !== "ANULADA").map(c => c.id));
      const creditoFiscal = creditoFiscalNeto(
        localCuentasPagar.filter(c => c.idCompania === idCompania && c.fechaRegistro.startsWith(periodo) && c.estado !== "ANULADA").reduce((s, c) => s + (c.ivaAcreditable || 0), 0),
        localCxpNotasCredito.filter(n => n.idCompania === idCompania && n.fecha.startsWith(periodo) && cuentasVigentes.has(n.idCuentaPagar)).reduce((s, n) => s + n.ivaAcreditable, 0)
      );
      const cierre = localCierresFiscales.find(c => c.idCompania === idCompania && c.tipo === "D104" && c.periodo === periodo);
      return { company, facturasMes, notasCreditoMes, notasDebitoMes, creditoFiscal, catalogoTarifas, yaCerrado: !!cierre, fechaCierre: cierre ? cierre.creadoEn : null };
    }
  }

  app.get("/api/reportes/clientes-sesiones", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      const desde = String(req.query.desde || "");
      const hasta = String(req.query.hasta || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) {
        return res.status(400).json({ error: "Parámetros desde/hasta inválidos. Use el formato YYYY-MM-DD." });
      }
      let citas: Array<{ idPaciente: number; fechaHora: string; estadoCita: string }>;
      let consultas: Array<{ idPaciente: number; fecha: string; estado?: string }>;
      let pacientes: Array<{ id: number; nombreCompleto: string }>;
      if (dbConnected && pool) {
        const [citasRows] = await pool.query("SELECT idPaciente, fechaHora, estadoCita FROM citas WHERE idCompania = ?", [idCompania]);
        citas = (citasRows as any[]).map(row => normalizeRow(row, 'id'));
        const [consultasRows] = await pool.query("SELECT idPaciente, fecha, estadoConsulta FROM consultas WHERE idCompania = ? AND activo = 1", [idCompania]);
        consultas = (consultasRows as any[]).map(row => normalizeRow(row, 'id_consulta')).map(c => ({ idPaciente: c.idPaciente, fecha: c.fecha, estado: c.estadoConsulta }));
        const [pacientesRows] = await pool.query("SELECT id_paciente, nombreCompleto FROM pacientes WHERE idCompania = ? AND activo = 1", [idCompania]);
        pacientes = (pacientesRows as any[]).map(row => normalizeRow(row, 'id_paciente')).map(p => ({ id: p.id, nombreCompleto: p.nombreCompleto }));
      } else {
        citas = localCitas.filter(c => c.idCompania === idCompania).map(c => ({ idPaciente: c.idPaciente, fechaHora: c.fechaHora, estadoCita: c.estadoCita }));
        consultas = localConsultations.filter(c => c.idCompania === idCompania && c.activo !== false).map(c => ({ idPaciente: c.idPaciente, fecha: c.fecha, estado: c.estado }));
        pacientes = localPatients.filter(p => p.idCompania === idCompania && p.activo !== false).map(p => ({ id: p.id, nombreCompleto: p.nombreCompleto }));
      }
      res.json(construirReporteClientesSesiones(desde, hasta, citas, consultas, pacientes));
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.get("/api/reportes/d104", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      const periodo = String(req.query.periodo || "");
      if (!/^\d{4}-\d{2}$/.test(periodo)) return res.status(400).json({ error: "Periodo inválido. Use el formato YYYY-MM." });
      const datos = await obtenerDatosD104(idCompania, periodo);
      if (!datos) return res.status(404).json({ error: "Empresa no encontrada." });
      res.json(construirReporteD104(periodo, datos.company, datos.facturasMes, datos.notasCreditoMes, datos.notasDebitoMes, datos.creditoFiscal, datos.yaCerrado, datos.fechaCierre, datos.catalogoTarifas));
    } catch (err: any) {
      res.status(err instanceof ParametroFaltanteError ? 503 : 500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // --- Reportes de IVA por período (compras desde el XML guardado y ventas desde lo emitido) ---
  // Solo Administrador, Contador o administrador SaaS; siempre acotado a la empresa de la sesión.
  function exigirLectorReportesIva(req: express.Request, res: express.Response): boolean {
    const session = sessionOf(req);
    if (session.rol !== "Administrador" && session.rol !== "Contador" && !isSaasAdmin(session)) {
      res.status(403).json({ error: "Solo un Administrador o un Contador puede consultar los reportes de IVA." });
      return false;
    }
    if (!dbConnected || !pool) {
      res.status(503).json({ error: "Los reportes de IVA necesitan la base de datos conectada." });
      return false;
    }
    return true;
  }

  const descripcionesTarifasIva = async (): Promise<Map<string, string>> =>
    new Map((await tarifasIvaCatalogo()).map(e => [e.codigo, e.descripcion]));

  async function construirReporteIvaCompras(idCompania: number, filtros: ReporteIvaCompras["filtros"]): Promise<ReporteIvaCompras> {
    const descripciones = await descripcionesTarifasIva();
    const avisos: string[] = [];
    // fechaEmision es el texto ISO del XML: el rango se compara como texto (usa el índice por fecha).
    const condiciones = ["f.idCompania = ?", "f.fechaEmision >= ?", "f.fechaEmision < ?", "f.tipoDocumento IN ('01', '02', '03', '04')"];
    const params: any[] = [idCompania, filtros.desde, sumarDiasCR(filtros.hasta, 1)];
    if (filtros.estado) { condiciones.push("f.estado = ?"); params.push(filtros.estado); }
    if (filtros.tipoDocumento) { condiciones.push("f.tipoDocumento = ?"); params.push(filtros.tipoDocumento); }
    const consultar = (columnaCondicion: string) => pool!.query(
      `SELECT f.id, f.origen, f.estado, f.idCuentaPagar, f.numeroConsecutivo, f.emisorNombre, f.xml, ${columnaCondicion} AS condicionImpuesto
         FROM facturas_proveedor_correo f
         LEFT JOIN cuentas_pagar c ON c.id = f.idCuentaPagar AND c.idCompania = f.idCompania
        WHERE ${condiciones.join(" AND ")}
        ORDER BY f.fechaEmision, f.id`,
      params
    );
    let rows: any[];
    try {
      [rows] = await consultar("c.condicionImpuesto") as any;
    } catch (err: any) {
      if (err?.code !== "ER_BAD_FIELD_ERROR") throw err;
      [rows] = await consultar("NULL") as any; // docs/sql/2026-12-12-cxp-condicion-impuesto.sql sin aplicar
    }

    let filas: ReporteIvaCompras["filas"] = [];
    for (const row of rows) {
      try {
        const detalle = parsearDetalleComprobante(String(row.xml || ""));
        filas.push(...filasCompraDesdeDetalle(detalle, {
          idComprobante: row.id,
          origen: row.origen === "MANUAL" ? "MANUAL" : "CORREO",
          estado: row.estado,
          idCuentaPagar: row.idCuentaPagar ?? null,
          condicionImpuesto: row.condicionImpuesto ?? null
        }));
        for (const adv of detalle.advertencias) {
          if (/tipo de cambio/i.test(adv)) avisos.push(`Comprobante ${row.numeroConsecutivo || row.id}: ${adv}`);
        }
      } catch (err: any) {
        avisos.push(`No se pudo leer el comprobante ${row.numeroConsecutivo || `#${row.id}`} de ${row.emisorNombre || "proveedor sin nombre"}: ${mensajeErrorPublico(err)}`);
      }
    }
    filas = filtrarFilasCompra(filas, filtros);
    const avisoDescartados = avisoComprobantesDescartados(filas, filtros);
    if (avisoDescartados) avisos.push(avisoDescartados);

    // Cuentas por pagar del período sin XML guardado (mismo criterio de fecha y de anuladas que el crédito fiscal del D-104).
    const consultarGastos = (columnaCondicion: string) => pool!.query(
      `SELECT c.id, c.fechaRegistro, p.nombre AS proveedorNombre, p.identificacion AS proveedorIdentificacion,
              c.numeroFacturaProveedor, c.claveComprobante, c.esServicio, c.montoTotal, c.ivaAcreditable, ${columnaCondicion} AS condicionImpuesto
         FROM cuentas_pagar c
         LEFT JOIN proveedores p ON p.id = c.idProveedor AND p.idCompania = c.idCompania
        WHERE c.idCompania = ? AND c.fechaRegistro >= ? AND c.fechaRegistro <= ? AND c.estado != 'ANULADA'
          AND (c.claveComprobante IS NULL OR c.claveComprobante = ''
               -- Las dos tablas tienen cotejamientos distintos: se convierte solo el lado de cuentas_pagar para conservar el índice de x.
               OR NOT EXISTS (SELECT 1 FROM facturas_proveedor_correo x WHERE x.idCompania = c.idCompania AND x.clave = CONVERT(c.claveComprobante USING utf8mb4) COLLATE utf8mb4_general_ci))
        ORDER BY c.fechaRegistro, c.id`,
      [idCompania, filtros.desde, filtros.hasta]
    );
    let cxpRows: any[];
    try {
      [cxpRows] = await consultarGastos("c.condicionImpuesto") as any;
    } catch (err: any) {
      if (err?.code !== "ER_BAD_FIELD_ERROR") throw err;
      [cxpRows] = await consultarGastos("NULL") as any; // docs/sql/2026-12-12-cxp-condicion-impuesto.sql sin aplicar
    }
    let gastosSinXml: GastoSinXml[] = cxpRows.map(r => ({
      idCuentaPagar: r.id,
      fecha: String(r.fechaRegistro instanceof Date ? r.fechaRegistro.toISOString() : r.fechaRegistro).slice(0, 10),
      proveedorNombre: r.proveedorNombre ?? null,
      proveedorIdentificacion: r.proveedorIdentificacion ?? null,
      numeroFactura: r.numeroFacturaProveedor ?? null,
      claveComprobante: r.claveComprobante || null,
      esServicio: !!r.esServicio,
      condicionImpuesto: r.condicionImpuesto ?? null,
      montoTotal: Number(r.montoTotal) || 0,
      ivaAcreditable: Number(r.ivaAcreditable) || 0
    }));
    // Un gasto sin XML no tiene tarifa, tipo, estado ni actividad: con esos filtros no aplica; el de proveedor sí.
    if (filtros.tarifa || filtros.tipoDocumento || filtros.estado || filtros.actividad) {
      gastosSinXml = [];
    } else if (filtros.proveedor) {
      const busqueda = filtros.proveedor;
      const digitos = soloDigitosDeBusqueda(busqueda);
      gastosSinXml = gastosSinXml.filter(g => digitos
        ? String(g.proveedorIdentificacion ?? "").replace(/\D/g, "").includes(digitos)
        : normalizarTexto(g.proveedorNombre).includes(normalizarTexto(busqueda)));
    }

    return {
      filtros, filas,
      resumenPorTarifa: resumenPorTarifa(filas, descripciones),
      totales: totalesReporte(filas, f => f.idComprobante),
      gastosSinXml, avisos
    };
  }

  async function construirReporteIvaVentas(idCompania: number, filtros: ReporteIvaVentas["filtros"]): Promise<ReporteIvaVentas> {
    const descripciones = await descripcionesTarifasIva();
    const condiciones = ["f.idCompania = ?", "f.ambiente = 'PRODUCCION'", "f.fechaEmision >= ?", "f.fechaEmision < ?", "f.tipoDocumento IN ('01', '02', '03', '04')"];
    const params: any[] = [idCompania, filtros.desde, sumarDiasCR(filtros.hasta, 1)];
    if (filtros.tipoDocumento) { condiciones.push("f.tipoDocumento = ?"); params.push(filtros.tipoDocumento); }
    // Mismo criterio que el D-104: factura/tiquete declarables, y notas de crédito/débito solo si Hacienda las aceptó.
    if (filtros.alcance !== "todos") {
      condiciones.push(`((f.tipoDocumento IN ('01', '04') AND ${SQL_FACTURA_DECLARABLE}) OR (f.tipoDocumento IN ('02', '03') AND f.estado = 'ACEPTADA'))`);
    }
    const [rows] = await pool!.query(
      `SELECT f.id_factura, f.tipoDocumento, f.clave, f.consecutivo, f.fechaEmision, f.estado, f.receptor_tipo_id, f.receptor_numero,
              f.receptor_nombre, f.condicionVenta, f.medioPago, r.clave AS claveReferencia
         FROM facturas f
         LEFT JOIN facturas r ON r.id_factura = f.idFacturaReferencia AND r.idCompania = f.idCompania
        WHERE ${condiciones.join(" AND ")}
        ORDER BY f.fechaEmision, f.id_factura`,
      params
    );
    const lineasPorFactura = await fetchLineasPorFactura((rows as any[]).map(r => r.id_factura));
    const facturas: FacturaVentaDato[] = (rows as any[]).map(r => ({
      idFactura: r.id_factura,
      tipoDocumento: r.tipoDocumento,
      clave: r.clave ?? null,
      consecutivo: r.consecutivo ?? null,
      fechaEmision: String(r.fechaEmision),
      estado: r.estado,
      clienteNombre: r.receptor_nombre ?? null,
      clienteTipoIdentificacion: r.receptor_tipo_id ?? null,
      clienteIdentificacion: r.receptor_numero ?? null,
      condicionVenta: r.condicionVenta ?? null,
      medioPago: r.medioPago ?? null,
      referencia: r.claveReferencia ?? null,
      lineas: (lineasPorFactura.get(r.id_factura) || []).map(l => ({
        numeroLinea: l.numeroLinea, codigoCabys: l.codigoCabys ?? null, detalle: l.detalle ?? "", unidadMedida: l.unidadMedida ?? null,
        cantidad: l.cantidad, precioUnitario: l.precioUnitario, porcentajeIva: l.porcentajeIva, codigoTarifaIva: l.codigoTarifaIva ?? null,
        montoDescuento: l.montoDescuento, subTotal: l.subTotal, montoIva: l.montoIva, montoTotalLinea: l.montoTotalLinea
      }))
    }));
    const filas = filtrarFilasVenta(filasVentaDesde(facturas), filtros);
    return { filtros, filas, resumenPorTarifa: resumenPorTarifa(filas, descripciones), totales: totalesReporte(filas, f => f.idFactura), avisos: [] };
  }

  // Valida los filtros del query; responde 400 y devuelve null si no son válidos.
  async function filtrosReporteIva<T>(req: express.Request, res: express.Response, validar: (q: Record<string, unknown>, maxDias: number) => { ok: true; filtros: T } | { ok: false; error: string }): Promise<T | null> {
    const resultado = validar(req.query as Record<string, unknown>, await parametroEntero("reporte_iva_rango_max_dias"));
    if (resultado.ok === false) {
      res.status(400).json({ error: resultado.error });
      return null;
    }
    return resultado.filtros;
  }

  const enviarXlsx = (res: express.Response, nombre: string, hojas: ReturnType<typeof hojasExcelCompras>) => {
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${nombre}"`);
    res.send(generarXlsx(hojas));
  };
  const errorReporteIva = (res: express.Response, err: any) =>
    res.status(err instanceof ParametroFaltanteError ? 503 : 500).json({ error: mensajeErrorPublico(err) });

  app.get(RUTAS_REPORTE_IVA.compras, requireAuth, async (req, res) => {
    try {
      if (!exigirLectorReportesIva(req, res)) return;
      const filtros = await filtrosReporteIva(req, res, validarFiltrosCompras);
      if (!filtros) return;
      res.json(await construirReporteIvaCompras(sessionOf(req).idCompania, filtros));
    } catch (err: any) {
      errorReporteIva(res, err);
    }
  });

  app.get(RUTAS_REPORTE_IVA.comprasExcel, requireAuth, async (req, res) => {
    try {
      if (!exigirLectorReportesIva(req, res)) return;
      const filtros = await filtrosReporteIva(req, res, validarFiltrosCompras);
      if (!filtros) return;
      const reporte = await construirReporteIvaCompras(sessionOf(req).idCompania, filtros);
      enviarXlsx(res, `iva-compras_${filtros.desde}_${filtros.hasta}.xlsx`, hojasExcelCompras(reporte));
    } catch (err: any) {
      errorReporteIva(res, err);
    }
  });

  app.get(RUTAS_REPORTE_IVA.ventas, requireAuth, async (req, res) => {
    try {
      if (!exigirLectorReportesIva(req, res)) return;
      const filtros = await filtrosReporteIva(req, res, validarFiltrosVentas);
      if (!filtros) return;
      res.json(await construirReporteIvaVentas(sessionOf(req).idCompania, filtros));
    } catch (err: any) {
      errorReporteIva(res, err);
    }
  });

  app.get(RUTAS_REPORTE_IVA.ventasExcel, requireAuth, async (req, res) => {
    try {
      if (!exigirLectorReportesIva(req, res)) return;
      const filtros = await filtrosReporteIva(req, res, validarFiltrosVentas);
      if (!filtros) return;
      const reporte = await construirReporteIvaVentas(sessionOf(req).idCompania, filtros);
      enviarXlsx(res, `iva-ventas_${filtros.desde}_${filtros.hasta}.xlsx`, hojasExcelVentas(reporte));
    } catch (err: any) {
      errorReporteIva(res, err);
    }
  });

  app.post("/api/reportes/d104/cerrar", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      const periodo = String(req.body.periodo || "");
      if (!/^\d{4}-\d{2}$/.test(periodo)) return res.status(400).json({ error: "Periodo inválido. Use el formato YYYY-MM." });
      const datos = await obtenerDatosD104(idCompania, periodo);
      if (!datos) return res.status(404).json({ error: "Empresa no encontrada." });
      if (datos.yaCerrado) return res.status(409).json({ error: `Ya existe un cierre D-104 para el período ${periodo}.` });
      const pendientesD104 = await comprobantesSinResolver(idCompania, periodo);
      if (pendientesD104.length > 0 && req.body.confirmarPendientes !== true) {
        return res.status(409).json({ error: mensajePendientesCierre(pendientesD104), pendientes: pendientesD104 });
      }

      const creadoEn = new Date().toISOString();
      const reporte = { ...construirReporteD104(periodo, datos.company, datos.facturasMes, datos.notasCreditoMes, datos.notasDebitoMes, datos.creditoFiscal, true, creadoEn, datos.catalogoTarifas) };

      if (dbConnected && pool) {
        try {
          await pool.query(
            "INSERT INTO cierres_fiscales (idCompania, tipo, periodo, datos, creadoPor, creadoEn) VALUES (?, 'D104', ?, ?, NULL, ?)",
            [idCompania, periodo, JSON.stringify(reporte), creadoEn]
          );
        } catch (err: any) {
          if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ error: `Ya existe un cierre D-104 para el período ${periodo}.` });
          throw err;
        }
      } else {
        if (localCierresFiscales.some(c => c.idCompania === idCompania && c.tipo === "D104" && c.periodo === periodo)) {
          return res.status(409).json({ error: `Ya existe un cierre D-104 para el período ${periodo}.` });
        }
        localCierresFiscales.push({ id: Math.max(0, ...localCierresFiscales.map(c => c.id), 0) + 1, idCompania, tipo: "D104", periodo, datos: reporte, creadoPor: null, creadoEn });
      }

      res.json(reporte);
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  const filaAParametrosRenta = (r: any): ParametrosRenta => ({
    anio: Number(r.anio),
    escalaFisica: typeof r.escalaFisica === "string" ? JSON.parse(r.escalaFisica) : r.escalaFisica,
    escalaJuridica: typeof r.escalaJuridica === "string" ? JSON.parse(r.escalaJuridica) : r.escalaJuridica,
    topeIngresosEscalaReducida: Number(r.topeIngresosEscalaReducida),
    tarifaGeneralJuridica: Number(r.tarifaGeneralJuridica),
    referenciaLegal: r.referenciaLegal || "",
    actualizadoEn: r.actualizadoEn || null
  });

  // Tramos del período pedido; si Hacienda aún no publicó (o nadie registró) los de ese año, los del
  // período más reciente anterior — el D-101 lo advierte. Sin ninguno registrado devuelve null.
  async function obtenerParametrosRenta(anio: number): Promise<ParametrosRenta | null> {
    if (dbConnected && pool) {
      const [rows] = await pool.query(
        "SELECT * FROM parametros_renta ORDER BY (anio <= ?) DESC, ABS(anio - ?) ASC LIMIT 1",
        [anio, anio]
      );
      const fila = (rows as any[])[0];
      return fila ? filaAParametrosRenta(fila) : null;
    }
    const ordenados = [...localParametrosRenta].sort((a, b) => Number(b.anio <= anio) - Number(a.anio <= anio) || Math.abs(a.anio - anio) - Math.abs(b.anio - anio));
    return ordenados[0] || null;
  }

  app.get("/api/parametros-renta", requireAuth, async (_req, res) => {
    try {
      if (dbConnected && pool) {
        const [rows] = await pool.query("SELECT * FROM parametros_renta ORDER BY anio DESC");
        return res.json((rows as any[]).map(filaAParametrosRenta));
      }
      res.json([...localParametrosRenta].sort((a, b) => b.anio - a.anio));
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Los tramos son nacionales (iguales para todas las empresas): solo el administrador SaaS los mantiene.
  app.put("/api/parametros-renta/:anio", requireAuth, requireSaasAdmin, async (req, res) => {
    try {
      const b = req.body || {};
      const escala = (e: any) => Array.isArray(e) ? e.map((t: any) => [t?.[0] == null || t?.[0] === "" ? null : Number(t[0]), Number(t?.[1])] as [number | null, number]) : [];
      const p: ParametrosRenta = {
        anio: parseInt(req.params.anio),
        escalaFisica: escala(b.escalaFisica),
        escalaJuridica: escala(b.escalaJuridica),
        topeIngresosEscalaReducida: Number(b.topeIngresosEscalaReducida),
        tarifaGeneralJuridica: Number(b.tarifaGeneralJuridica),
        referenciaLegal: String(b.referenciaLegal || "").trim().slice(0, 255),
        actualizadoEn: new Date().toISOString()
      };
      const problema = validarParametrosRenta(p);
      if (problema) return res.status(400).json({ error: problema });

      if (dbConnected && pool) {
        await pool.query(
          "INSERT INTO parametros_renta (anio, escalaFisica, escalaJuridica, topeIngresosEscalaReducida, tarifaGeneralJuridica, referenciaLegal, actualizadoEn) VALUES (?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE escalaFisica = VALUES(escalaFisica), escalaJuridica = VALUES(escalaJuridica), topeIngresosEscalaReducida = VALUES(topeIngresosEscalaReducida), tarifaGeneralJuridica = VALUES(tarifaGeneralJuridica), referenciaLegal = VALUES(referenciaLegal), actualizadoEn = VALUES(actualizadoEn)",
          [p.anio, JSON.stringify(p.escalaFisica), JSON.stringify(p.escalaJuridica), p.topeIngresosEscalaReducida, p.tarifaGeneralJuridica, p.referenciaLegal, p.actualizadoEn]
        );
      } else {
        localParametrosRenta = [...localParametrosRenta.filter(x => x.anio !== p.anio), p];
      }
      res.json(p);
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Bienes de capital de la empresa (cuentas por pagar no anuladas con esBienCapital) con su
  // depreciación del año; cuentan sin importar el año de la compra.
  async function bienesCapitalDelAnio(idCompania: number, anio: number) {
    let cuentas: Parameters<typeof calcularBienesCapital>[0];
    if (dbConnected && pool) {
      const [rows] = await pool.query(
        `SELECT c.id, c.numeroFacturaProveedor, DATE_FORMAT(c.fechaRegistro, '%Y-%m-%d') AS fechaRegistro, c.fechaInicioUso,
                c.montoTotal, c.ivaAcreditable, p.nombre AS proveedor, a.nombre AS categoria, a.tasaDepreciacionAnual
           FROM cuentas_pagar c
           LEFT JOIN proveedores p ON p.id = c.idProveedor
           LEFT JOIN activos_categorias a ON a.id = c.idCategoriaActivo
          WHERE c.idCompania = ? AND c.esBienCapital = 1 AND c.estado != 'ANULADA'`,
        [idCompania]
      );
      const notas = await fetchNotasCreditoPorCuenta((rows as any[]).map(r => r.id));
      cuentas = (rows as any[]).map(r => ({
        idCuentaPagar: r.id,
        proveedor: String(r.proveedor ?? ""),
        numeroFactura: r.numeroFacturaProveedor ?? null,
        fechaRegistro: String(r.fechaRegistro),
        fechaInicioUso: r.fechaInicioUso || null,
        categoria: r.categoria ?? null,
        tasaAnual: Number(r.tasaDepreciacionAnual) || 0,
        montoTotal: Number(r.montoTotal),
        ivaAcreditable: Number(r.ivaAcreditable) || 0,
        notasCredito: notas.get(r.id) || []
      }));
    } else {
      cuentas = localCuentasPagar
        .filter(c => c.idCompania === idCompania && c.esBienCapital && c.estado !== "ANULADA")
        .map(c => {
          const categoria = localActivosCategorias.find(a => a.id === c.idCategoriaActivo);
          return {
            idCuentaPagar: c.id,
            proveedor: localProveedores.find(p => p.id === c.idProveedor)?.nombre ?? "",
            numeroFactura: c.numeroFacturaProveedor,
            fechaRegistro: c.fechaRegistro,
            fechaInicioUso: c.fechaInicioUso || null,
            categoria: categoria?.nombre ?? null,
            tasaAnual: categoria?.tasaDepreciacionAnual ?? 0,
            montoTotal: c.montoTotal,
            ivaAcreditable: c.ivaAcreditable || 0,
            notasCredito: localCxpNotasCredito.filter(n => n.idCuentaPagar === c.id)
          };
        });
    }
    return calcularBienesCapital(cuentas, anio);
  }

  async function obtenerDatosD101(idCompania: number, anio: number) {
    const anioStr = String(anio);
    if (dbConnected && pool) {
      const [companyRows] = await pool.query("SELECT * FROM companias WHERE id_compania = ?", [idCompania]);
      const company: Company | undefined = (companyRows as any[]).map(row => normalizeRow(row, 'id_compania'))[0];
      if (!company) return null;

      // Mismo criterio que el D-104: la venta cuenta en el año en que se facturó y su Nota de
      // Crédito resta en el año en que se emitió. Antes el D-101 solo sumaba las facturas que
      // seguían ACEPTADAS e ignoraba las Notas de Crédito, así que una NC parcial nunca rebajaba el
      // ingreso, y anular en enero una factura de diciembre la sacaba del año ya cerrado.
      const [facturaRows] = await pool.query(
        `SELECT f.id_factura, f.subtotal, f.totalIva FROM facturas f WHERE f.idCompania = ? AND f.tipoDocumento IN ('01', '04') AND f.fechaEmision LIKE ? AND f.ambiente = 'PRODUCCION' AND ${SQL_FACTURA_DECLARABLE}`,
        [idCompania, `${anioStr}%`]
      );
      const facturasAnio = facturaRows as any[];

      const [ncRows] = await pool.query(
        "SELECT id_factura, subtotal, totalIva FROM facturas WHERE idCompania = ? AND tipoDocumento = '03' AND fechaEmision LIKE ? AND ambiente = 'PRODUCCION' AND estado = 'ACEPTADA'",
        [idCompania, `${anioStr}%`]
      );
      const notasCreditoAnio = ncRows as any[];

      const [ndRows] = await pool.query(
        "SELECT id_factura, subtotal, totalIva FROM facturas WHERE idCompania = ? AND tipoDocumento = '02' AND fechaEmision LIKE ? AND ambiente = 'PRODUCCION' AND estado = 'ACEPTADA'",
        [idCompania, `${anioStr}%`]
      );
      const notasDebitoAnio = ndRows as any[];

      // Lo deducible de una compra es su costo SIN IVA: el IVA acreditable ya se recupera como
      // crédito fiscal en el D-104, y deducirlo también aquí lo contaba dos veces (corrección del
      // POS de restaurante, d104Compras.ts). Lo que el proveedor cobra sin IVA propio sí queda deducible.
      // Los bienes de capital NO se deducen aquí: se depreciaron aparte (bienesCapital).
      const [cxpRows] = await pool.query(
        "SELECT COALESCE(SUM(montoTotal - ivaAcreditable), 0) AS total FROM cuentas_pagar WHERE idCompania = ? AND fechaRegistro LIKE ? AND estado != 'ANULADA' AND esBienCapital = 0",
        [idCompania, `${anioStr}%`]
      );
      // Menos la base (total − IVA) de las notas de crédito del proveedor emitidas en el año
      // (las de un bien de capital ya rebajan su costo depreciable, no el gasto del año).
      const [ncAnioRows] = await pool.query(
        `SELECT nc.montoTotal, nc.ivaAcreditable FROM cxp_notas_credito nc
           JOIN cuentas_pagar c ON c.id = nc.idCuentaPagar
          WHERE nc.idCompania = ? AND DATE_FORMAT(nc.fecha, '%Y') = ? AND c.estado != 'ANULADA' AND c.esBienCapital = 0`,
        [idCompania, anioStr]
      );
      const comprasCxPAnio = comprasDeduciblesNetas(
        Number((cxpRows as any[])[0]?.total) || 0,
        (ncAnioRows as any[]).map(n => ({ montoTotal: Number(n.montoTotal), ivaAcreditable: Number(n.ivaAcreditable) }))
      );

      const [gmRows] = await pool.query("SELECT * FROM d101_gastos_manuales WHERE idCompania = ? AND anio = ?", [idCompania, anio]);
      const gm = (gmRows as any[])[0];
      const gastosManuales: GastosManualesAnuales = gm
        ? { alquileres: Number(gm.alquileres), servicios: Number(gm.servicios), planilla: Number(gm.planilla), otros: Number(gm.otros) }
        : { alquileres: 0, servicios: 0, planilla: 0, otros: 0 };

      const [cierreRows] = await pool.query("SELECT * FROM cierres_fiscales WHERE idCompania = ? AND tipo = 'D101' AND periodo = ?", [idCompania, anioStr]);
      const cierre = (cierreRows as any[])[0];

      return { company, facturasAnio, notasCreditoAnio, notasDebitoAnio, comprasCxPAnio, gastosManuales, bienesCapital: await bienesCapitalDelAnio(idCompania, anio), yaCerrado: !!cierre, fechaCierre: cierre ? cierre.creadoEn : null, parametrosRenta: await obtenerParametrosRenta(anio) };
    } else {
      const company = localCompanies.find(c => c.id === idCompania);
      if (!company) return null;
      const facturasAnio = localFacturas.filter(f => f.idCompania === idCompania && (f.tipoDocumento === "01" || f.tipoDocumento === "04") && f.fechaEmision.startsWith(anioStr) && f.ambiente === "PRODUCCION" && esFacturaDeclarableLocal(f));
      const notasCreditoAnio = localFacturas.filter(f => f.idCompania === idCompania && f.tipoDocumento === "03" && f.fechaEmision.startsWith(anioStr) && f.ambiente === "PRODUCCION" && f.estado === "ACEPTADA");
      const notasDebitoAnio = localFacturas.filter(f => f.idCompania === idCompania && f.tipoDocumento === "02" && f.fechaEmision.startsWith(anioStr) && f.ambiente === "PRODUCCION" && f.estado === "ACEPTADA");
      const cuentasVigentes = new Set(localCuentasPagar.filter(c => c.idCompania === idCompania && c.estado !== "ANULADA").map(c => c.id));
      const cuentasDeducibles = new Set(Array.from(cuentasVigentes).filter(id => !localCuentasPagar.find(c => c.id === id)?.esBienCapital));
      const comprasCxPAnio = comprasDeduciblesNetas(
        localCuentasPagar.filter(c => c.idCompania === idCompania && c.fechaRegistro.startsWith(anioStr) && c.estado !== "ANULADA" && !c.esBienCapital).reduce((s, c) => s + c.montoTotal - (c.ivaAcreditable || 0), 0),
        localCxpNotasCredito.filter(n => n.idCompania === idCompania && n.fecha.startsWith(anioStr) && cuentasDeducibles.has(n.idCuentaPagar))
      );
      const gm = localGastosManuales.find(g => g.idCompania === idCompania && g.anio === anio);
      const gastosManuales: GastosManualesAnuales = gm
        ? { alquileres: gm.alquileres, servicios: gm.servicios, planilla: gm.planilla, otros: gm.otros }
        : { alquileres: 0, servicios: 0, planilla: 0, otros: 0 };
      const cierre = localCierresFiscales.find(c => c.idCompania === idCompania && c.tipo === "D101" && c.periodo === anioStr);
      return { company, facturasAnio, notasCreditoAnio, notasDebitoAnio, comprasCxPAnio, gastosManuales, bienesCapital: await bienesCapitalDelAnio(idCompania, anio), yaCerrado: !!cierre, fechaCierre: cierre ? cierre.creadoEn : null, parametrosRenta: await obtenerParametrosRenta(anio) };
    }
  }

  app.get("/api/reportes/d101", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      const anio = parseInt(String(req.query.anio || ""));
      if (!Number.isFinite(anio) || anio < 2000 || anio > 2100) return res.status(400).json({ error: "Año inválido." });
      const datos = await obtenerDatosD101(idCompania, anio);
      if (!datos) return res.status(404).json({ error: "Empresa no encontrada." });
      res.json(construirReporteD101(anio, datos.company, datos.facturasAnio, datos.notasCreditoAnio, datos.notasDebitoAnio, datos.comprasCxPAnio, datos.gastosManuales, datos.yaCerrado, datos.fechaCierre, datos.parametrosRenta, datos.bienesCapital));
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.put("/api/reportes/d101-gastos-manuales", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      const anio = parseInt(req.body.anio);
      if (!Number.isFinite(anio) || anio < 2000 || anio > 2100) return res.status(400).json({ error: "Año inválido." });
      const gastos: GastosManualesAnuales = {
        alquileres: Math.max(0, parseFloat(req.body.alquileres) || 0),
        servicios: Math.max(0, parseFloat(req.body.servicios) || 0),
        planilla: Math.max(0, parseFloat(req.body.planilla) || 0),
        otros: Math.max(0, parseFloat(req.body.otros) || 0)
      };

      const yaCerrado = dbConnected && pool
        ? ((await pool.query("SELECT id FROM cierres_fiscales WHERE idCompania = ? AND tipo = 'D101' AND periodo = ?", [idCompania, String(anio)]))[0] as any[]).length > 0
        : localCierresFiscales.some(c => c.idCompania === idCompania && c.tipo === "D101" && c.periodo === String(anio));
      if (yaCerrado) return res.status(400).json({ error: `El año ${anio} ya tiene una liquidación de Renta presentada — sus gastos ya no se pueden editar.` });

      if (dbConnected && pool) {
        await pool.query(
          "INSERT INTO d101_gastos_manuales (idCompania, anio, alquileres, servicios, planilla, otros, actualizadoEn) VALUES (?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE alquileres = VALUES(alquileres), servicios = VALUES(servicios), planilla = VALUES(planilla), otros = VALUES(otros), actualizadoEn = VALUES(actualizadoEn)",
          [idCompania, anio, gastos.alquileres, gastos.servicios, gastos.planilla, gastos.otros, new Date().toISOString()]
        );
      } else {
        const existing = localGastosManuales.find(g => g.idCompania === idCompania && g.anio === anio);
        if (existing) Object.assign(existing, gastos);
        else localGastosManuales.push({ idCompania, anio, ...gastos });
      }

      res.json(gastos);
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/reportes/d101/cerrar", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      const anio = parseInt(req.body.anio);
      if (!Number.isFinite(anio) || anio < 2000 || anio > 2100) return res.status(400).json({ error: "Año inválido." });
      const datos = await obtenerDatosD101(idCompania, anio);
      if (!datos) return res.status(404).json({ error: "Empresa no encontrada." });
      if (datos.yaCerrado) return res.status(409).json({ error: `Ya existe una liquidación de Renta para el año ${anio}.` });
      const pendientesD101 = await comprobantesSinResolver(idCompania, String(anio));
      if (pendientesD101.length > 0 && req.body.confirmarPendientes !== true) {
        return res.status(409).json({ error: mensajePendientesCierre(pendientesD101), pendientes: pendientesD101 });
      }

      const creadoEn = new Date().toISOString();
      const reporte = construirReporteD101(anio, datos.company, datos.facturasAnio, datos.notasCreditoAnio, datos.notasDebitoAnio, datos.comprasCxPAnio, datos.gastosManuales, true, creadoEn, datos.parametrosRenta, datos.bienesCapital);

      if (dbConnected && pool) {
        try {
          await pool.query(
            "INSERT INTO cierres_fiscales (idCompania, tipo, periodo, datos, creadoPor, creadoEn) VALUES (?, 'D101', ?, ?, NULL, ?)",
            [idCompania, String(anio), JSON.stringify(reporte), creadoEn]
          );
        } catch (err: any) {
          if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ error: `Ya existe una liquidación de Renta para el año ${anio}.` });
          throw err;
        }
      } else {
        if (localCierresFiscales.some(c => c.idCompania === idCompania && c.tipo === "D101" && c.periodo === String(anio))) {
          return res.status(409).json({ error: `Ya existe una liquidación de Renta para el año ${anio}.` });
        }
        localCierresFiscales.push({ id: Math.max(0, ...localCierresFiscales.map(c => c.id), 0) + 1, idCompania, tipo: "D101", periodo: String(anio), datos: reporte, creadoPor: null, creadoEn });
      }

      res.json(reporte);
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.get("/api/reportes/cierres", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      const tipo = req.query.tipo === "D101" ? "D101" : "D104";
      if (dbConnected && pool) {
        const [rows] = await pool.query("SELECT * FROM cierres_fiscales WHERE idCompania = ? AND tipo = ? ORDER BY periodo DESC", [idCompania, tipo]);
        res.json((rows as any[]).map(r => ({ ...r, datos: typeof r.datos === "string" ? JSON.parse(r.datos) : r.datos })));
      } else {
        res.json(localCierresFiscales.filter(c => c.idCompania === idCompania && c.tipo === tipo).sort((a, b) => b.periodo.localeCompare(a.periodo)));
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // 6. SMTP Configs
  app.get("/api/smtp-configs", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      let rows: CompaniaSmtpConfig[];
      if (dbConnected && pool) {
        const [dbRows] = await pool.query("SELECT * FROM compania_smtp_config WHERE idCompania = ?", [idCompania]);
        rows = (dbRows as any[]).map(row => ({ ...row, activo: !!row.activo }));
      } else {
        rows = localSmtpConfigs.filter(c => c.idCompania === idCompania);
      }
      const sanitized = rows.map(row => ({
        ...row,
        smtpPasswordCifrado: "",
        tieneContrasena: !!row.smtpPasswordCifrado
      }));
      res.json(sanitized);
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/smtp-configs", requireAuth, async (req, res) => {
    try {
      const s = req.body;
      const idCompania = sessionOf(req).idCompania;

      let existingPassword = "";
      if (dbConnected && pool) {
        const [existingRows] = await pool.query("SELECT smtpPasswordCifrado FROM compania_smtp_config WHERE idCompania = ?", [idCompania]);
        existingPassword = (existingRows as any[])[0]?.smtpPasswordCifrado || "";
      } else {
        existingPassword = localSmtpConfigs.find(c => c.idCompania === idCompania)?.smtpPasswordCifrado || "";
      }

      const smtpPasswordCifrado = s.smtpPassword && String(s.smtpPassword).trim()
        ? encryptSecret(String(s.smtpPassword).trim())
        : existingPassword;

      if (dbConnected && pool) {
        const [exists] = await pool.query("SELECT id FROM compania_smtp_config WHERE idCompania = ?", [idCompania]);
        let responseId: number;
        if ((exists as any).length > 0) {
          await pool.query(
            "UPDATE compania_smtp_config SET proveedor = ?, smtpHost = ?, smtpPort = ?, smtpSeguridad = ?, smtpUsuario = ?, smtpPasswordCifrado = ?, remitenteNombre = ?, remitenteCorreo = ?, recordatorioHorasAntes = ?, activo = ? WHERE idCompania = ?",
            [s.provider || s.proveedor, s.smtpHost, parseInt(s.smtpPort), s.smtpSeguridad, s.smtpUsuario, smtpPasswordCifrado, s.remitenteNombre, s.remitenteCorreo, parseInt(s.recordatorioHorasAntes), s.activo ? 1 : 0, idCompania]
          );
          responseId = (exists as any)[0].id;
        } else {
          const [result] = await pool.query(
            "INSERT INTO compania_smtp_config (idCompania, proveedor, smtpHost, smtpPort, smtpSeguridad, smtpUsuario, smtpPasswordCifrado, remitenteNombre, remitenteCorreo, recordatorioHorasAntes, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [idCompania, s.provider || s.proveedor, s.smtpHost, parseInt(s.smtpPort), s.smtpSeguridad, s.smtpUsuario, smtpPasswordCifrado, s.remitenteNombre, s.remitenteCorreo, parseInt(s.recordatorioHorasAntes), s.activo ? 1 : 0]
          );
          responseId = (result as any).insertId;
        }
        res.json({
          id: responseId,
          idCompania,
          proveedor: s.provider || s.proveedor,
          smtpHost: s.smtpHost,
          smtpPort: parseInt(s.smtpPort),
          smtpSeguridad: s.smtpSeguridad,
          smtpUsuario: s.smtpUsuario,
          remitenteNombre: s.remitenteNombre,
          remitenteCorreo: s.remitenteCorreo,
          recordatorioHorasAntes: parseInt(s.recordatorioHorasAntes),
          activo: !!s.activo,
          smtpPasswordCifrado: "",
          tieneContrasena: !!smtpPasswordCifrado
        });
      } else {
        const index = localSmtpConfigs.findIndex(item => item.idCompania === idCompania);
        const stored: CompaniaSmtpConfig = {
          id: index !== -1 ? localSmtpConfigs[index].id : Math.max(0, ...localSmtpConfigs.map(item => item.id)) + 1,
          idCompania,
          proveedor: s.proveedor,
          smtpHost: s.smtpHost,
          smtpPort: parseInt(s.smtpPort),
          smtpSeguridad: s.smtpSeguridad,
          smtpUsuario: s.smtpUsuario,
          smtpPasswordCifrado,
          remitenteNombre: s.remitenteNombre,
          remitenteCorreo: s.remitenteCorreo,
          recordatorioHorasAntes: parseInt(s.recordatorioHorasAntes),
          activo: !!s.activo
        };
        if (index !== -1) {
          localSmtpConfigs[index] = stored;
        } else {
          localSmtpConfigs.push(stored);
        }
        res.json({ ...stored, smtpPasswordCifrado: "", tieneContrasena: !!smtpPasswordCifrado });
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Prueba de la configuración SMTP: verifica la conexión/credenciales y envía un correo de
  // prueba ÚNICAMENTE al correo del usuario de la sesión (leído de la BD, nunca del body),
  // para que el endpoint no pueda usarse como relay de correo.
  app.post("/api/smtp-configs/probar", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      const idCompania = parseInt(req.body?.idCompania);
      if (!Number.isInteger(idCompania)) {
        return res.status(400).json({ ok: false, error: "Indique la empresa a probar." });
      }
      if (!isSaasAdmin(session) && !(session.rol === "Administrador" && canAccessCompany(session, idCompania))) {
        return res.status(403).json({ ok: false, error: "No autorizado." });
      }

      let smtpConfig: CompaniaSmtpConfig | undefined;
      let correoDestino = "";
      if (dbConnected && pool) {
        const [smtpRows] = await pool.query("SELECT * FROM compania_smtp_config WHERE idCompania = ?", [idCompania]);
        const smtpRow = (smtpRows as any[])[0];
        smtpConfig = smtpRow ? { ...smtpRow, activo: !!smtpRow.activo } : undefined;
        const [userRows] = await pool.query("SELECT correo FROM usuarios WHERE id_usuario = ?", [session.userId]);
        correoDestino = String((userRows as any[])[0]?.correo || "").trim();
      } else {
        smtpConfig = localSmtpConfigs.find(s => s.idCompania === idCompania);
        correoDestino = String(localUsers.find(u => u.id === session.userId)?.correo || "").trim();
      }

      if (!smtpConfig || !smtpConfig.smtpHost || !smtpConfig.smtpPasswordCifrado) {
        return res.status(400).json({ ok: false, error: "Guarde primero la configuración SMTP (servidor, usuario y contraseña) de esta empresa." });
      }
      if (!correoDestino) {
        return res.status(400).json({ ok: false, error: "Su usuario no tiene un correo registrado para recibir la prueba." });
      }
      const company = await fetchCompanyById(idCompania);
      if (!company) {
        return res.status(404).json({ ok: false, error: "Empresa no encontrada." });
      }

      const detalleError = (err: any) =>
        [err?.code, err?.responseCode, err?.response || err?.message].filter(Boolean).join(" ");

      try {
        await createTransportFromConfig(smtpConfig).verify();
      } catch (err: any) {
        console.error("[SmtpProbar] Fallo verify:", err.code, err.responseCode, err.message);
        return res.json({ ok: false, error: `No se pudo conectar/autenticar con el servidor SMTP: ${detalleError(err)}` });
      }

      try {
        const rendered = renderSmtpTestEmail({ company });
        const envio = await sendMail(smtpConfig, { to: correoDestino, subject: rendered.subject, html: rendered.html, text: rendered.text });
        res.json({ ok: true, messageId: envio.messageId, accepted: envio.accepted, rejected: envio.rejected });
      } catch (err: any) {
        console.error("[SmtpProbar] Fallo envío:", err.code, err.responseCode, err.message);
        res.json({ ok: false, error: `El servidor SMTP rechazó el envío: ${detalleError(err)}` });
      }
    } catch (err: any) {
      res.status(500).json({ ok: false, error: mensajeErrorPublico(err) });
    }
  });

  // --- CxP: facturas de proveedor recibidas por correo (spec 2026-10-19-cxp-lectura-correo) ---
  // Portado del ERP-Elrotech. La bandeja no crea cuentas por pagar: Importar reutiliza
  // POST /api/cxp/importar-xml con el XML guardado y luego marca el comprobante como IMPORTADA.
  // Sin modo en memoria: la bandeja y el buzón viven solo en la BD.

  const sinBdCorreo = (res: express.Response) =>
    res.status(503).json({ error: "La lectura de correo necesita la base de datos conectada." });

  async function cargarImapConfig(idCompania: number): Promise<any | undefined> {
    const [rows] = await pool!.query("SELECT * FROM compania_imap_config WHERE idCompania = ?", [idCompania]);
    return (rows as any[])[0];
  }

  const configImapDe = (row: any): ConfigImap => ({
    imapHost: row.imapHost || "",
    imapPort: Number(row.imapPort) || 0,
    imapSeguro: !!row.imapSeguro,
    imapUsuario: row.imapUsuario || "",
    imapPassword: row.imapPasswordCifrado ? decryptSecret(row.imapPasswordCifrado) : "",
    imapCarpeta: row.imapCarpeta || "INBOX"
  });

  // Lo único que viaja al navegador: nunca la contraseña, solo si existe.
  const imapConfigPublica = (row: any): CompaniaImapConfig => ({
    imapHost: row?.imapHost || "",
    imapPort: Number(row?.imapPort) || 993,
    imapSeguro: row ? !!row.imapSeguro : true,
    imapUsuario: row?.imapUsuario || "",
    imapCarpeta: row?.imapCarpeta || "INBOX",
    activo: !!row?.activo,
    verificadaEn: row?.verificadaEn || null,
    tieneContrasena: !!row?.imapPasswordCifrado
  });

  app.get("/api/imap-config", requireAuth, async (req, res) => {
    try {
      if (!dbConnected || !pool) return sinBdCorreo(res);
      res.json(imapConfigPublica(await cargarImapConfig(sessionOf(req).idCompania)));
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/imap-config", requireAuth, async (req, res) => {
    try {
      if (!dbConnected || !pool) return sinBdCorreo(res);
      const idCompania = sessionOf(req).idCompania;
      const b = req.body || {};
      const imapHost = String(b.imapHost || "").trim().slice(0, 255);
      const imapUsuario = String(b.imapUsuario || "").trim().slice(0, 255);
      const imapSeguro = b.imapSeguro !== false;
      const imapPort = parseInt(b.imapPort) || (imapSeguro ? 993 : 143);
      if (imapPort < 1 || imapPort > 65535) return res.status(400).json({ error: "El puerto IMAP no es válido." });
      const imapCarpeta = carpetasDe(b.imapCarpeta).join(", ").slice(0, 500);
      const activo = !!b.activo;

      const previo = await cargarImapConfig(idCompania);
      const passwordNueva = String(b.imapPassword || "").trim();
      const imapPasswordCifrado = passwordNueva ? encryptSecret(passwordNueva) : (previo?.imapPasswordCifrado || null);
      if (activo && (!imapHost || !imapUsuario || !imapPasswordCifrado)) {
        return res.status(400).json({ error: "Para activar la lectura indique servidor, usuario y contraseña del buzón." });
      }
      // Otro buzón (host o usuario distinto): su avance no sirve y se relee la ventana completa.
      // Cambiar cualquier credencial obliga a volver a probar la conexión.
      const otroBuzon = !previo || previo.imapHost !== imapHost || previo.imapUsuario !== imapUsuario;
      const credencialesCambiaron = otroBuzon || !!passwordNueva || Number(previo.imapPort) !== imapPort || !!previo.imapSeguro !== imapSeguro;

      if (previo) {
        await pool.query(
          "UPDATE compania_imap_config SET imapHost = ?, imapPort = ?, imapSeguro = ?, imapUsuario = ?, imapPasswordCifrado = ?, imapCarpeta = ?, activo = ?, avance = IF(?, NULL, avance), verificadaEn = IF(?, NULL, verificadaEn) WHERE idCompania = ?",
          [imapHost, imapPort, imapSeguro ? 1 : 0, imapUsuario, imapPasswordCifrado, imapCarpeta, activo ? 1 : 0, otroBuzon ? 1 : 0, credencialesCambiaron ? 1 : 0, idCompania]
        );
      } else {
        await pool.query(
          "INSERT INTO compania_imap_config (idCompania, imapHost, imapPort, imapSeguro, imapUsuario, imapPasswordCifrado, imapCarpeta, activo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          [idCompania, imapHost, imapPort, imapSeguro ? 1 : 0, imapUsuario, imapPasswordCifrado, imapCarpeta, activo ? 1 : 0]
        );
      }
      res.json(imapConfigPublica(await cargarImapConfig(idCompania)));
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/imap-config/probar", requireAuth, async (req, res) => {
    try {
      if (!dbConnected || !pool) return sinBdCorreo(res);
      const idCompania = sessionOf(req).idCompania;
      const row = await cargarImapConfig(idCompania);
      if (!row?.imapHost || !row?.imapUsuario || !row?.imapPasswordCifrado) {
        return res.status(400).json({ error: "Guarde primero el servidor, usuario y contraseña del buzón." });
      }
      try {
        await verificarConexionImap(configImapDe(row));
      } catch (err: any) {
        await pool.query("UPDATE compania_imap_config SET verificadaEn = NULL WHERE idCompania = ?", [idCompania]);
        return res.status(400).json({ error: mensajeErrorPublico(err) || "No se pudo conectar al buzón." });
      }
      const verificadaEn = new Date().toISOString();
      await pool.query("UPDATE compania_imap_config SET verificadaEn = ? WHERE idCompania = ?", [verificadaEn, idCompania]);
      res.json({ verificadaEn });
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.get("/api/imap-config/carpetas", requireAuth, async (req, res) => {
    try {
      if (!dbConnected || !pool) return sinBdCorreo(res);
      const row = await cargarImapConfig(sessionOf(req).idCompania);
      if (!row?.imapHost || !row?.imapUsuario || !row?.imapPasswordCifrado) {
        return res.status(400).json({ error: "Guarde primero el servidor, usuario y contraseña del buzón." });
      }
      try {
        res.json(await listarCarpetas(configImapDe(row)));
      } catch (err: any) {
        res.status(502).json({ error: mensajeErrorPublico(err) || "No se pudieron listar las carpetas del buzón." });
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Sin la columna `xml` (LONGTEXT): solo metadatos. El XML se pide uno por uno al importar.
  app.get("/api/facturas-correo", requireAuth, async (req, res) => {
    try {
      if (!dbConnected || !pool) return sinBdCorreo(res);
      const params: any[] = [sessionOf(req).idCompania];
      const estado = String(req.query.estado || "");
      let filtro = "";
      if (["PENDIENTE", "IMPORTADA", "DESCARTADA"].includes(estado)) {
        filtro = " AND estado = ?";
        params.push(estado);
      }
      // Rango por fecha de emisión del comprobante (fechaEmision guarda el texto ISO del XML) y búsqueda de texto.
      for (const [nombre, operador] of [["desde", ">="], ["hasta", "<="]] as const) {
        const valor = req.query[nombre] == null ? "" : String(req.query[nombre]).trim();
        if (!valor) continue;
        if (!esFechaYmdReal(valor)) return res.status(400).json({ error: `La fecha «${nombre}» debe tener el formato AAAA-MM-DD y ser una fecha real.` });
        filtro += ` AND LEFT(fechaEmision, 10) ${operador} ?`;
        params.push(valor);
      }
      const busqueda = req.query.q == null ? "" : String(req.query.q).trim().slice(0, 100);
      if (busqueda) {
        const patron = `%${busqueda.replace(/[\\%_]/g, c => `\\${c}`)}%`;
        filtro += " AND (emisorNombre LIKE ? OR emisorIdentificacion LIKE ? OR numeroConsecutivo LIKE ? OR clave LIKE ?)";
        params.push(patron, patron, patron, patron);
      }
      const [rows] = await pool.query(
        `SELECT id, tipoDocumento, clave, numeroConsecutivo, fechaEmision, emisorNombre, emisorIdentificacion, montoTotal,
                moneda, tipoCambio, remitente, asunto, fechaCorreo, nombreArchivo, estado, idCuentaPagar, motivoDescarte, procesadoEn
           FROM facturas_proveedor_correo WHERE idCompania = ? AND origen = 'CORREO'${filtro}
          ORDER BY fechaCorreo DESC, id DESC LIMIT 300`,
        params
      );
      res.json((rows as any[]).map(r => ({ ...r, montoTotal: Number(r.montoTotal), tipoCambio: Number(r.tipoCambio) })));
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Cuántos comprobantes esperan decisión (para el aviso del menú). Va ANTES de las rutas con :id.
  app.get("/api/facturas-correo/resumen", requireAuth, async (req, res) => {
    try {
      if (!dbConnected || !pool) {
        const sinBd: FacturaCorreoResumen = { pendientes: 0 };
        return res.json(sinBd);
      }
      const [rows] = await pool.query("SELECT COUNT(*) AS pendientes FROM facturas_proveedor_correo WHERE idCompania = ? AND origen = 'CORREO' AND estado = 'PENDIENTE'", [sessionOf(req).idCompania]);
      const resumen: FacturaCorreoResumen = { pendientes: Number((rows as any[])[0]?.pendientes) || 0 };
      res.json(resumen);
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Completa con datos de la empresa de la sesión lo que el parser no puede saber: si el comprobante
  // está a nombre de la empresa y si el emisor ya es un proveedor registrado.
  async function completarDetalleComprobante(detalle: DetalleComprobante, idCompania: number): Promise<DetalleComprobante> {
    const empresa = await fetchCompanyById(idCompania);
    const cedulaEmpresa = empresa ? limpiarIdentificacion(empresa.identificacion) : "";
    const receptorId = detalle.receptor?.identificacion || null;
    detalle.receptorEsLaEmpresa = receptorId ? mismaIdentificacion(receptorId, cedulaEmpresa) : null;
    const emisorId = detalle.emisor.identificacion;
    let proveedores: Array<{ id: number; nombre: string; identificacion: string }> = [];
    if (emisorId) {
      if (dbConnected && pool) {
        const [rows] = await pool.query("SELECT id, nombre, identificacion FROM proveedores WHERE idCompania = ?", [idCompania]);
        proveedores = rows as any[];
      } else {
        proveedores = localProveedores.filter(p => p.idCompania === idCompania);
      }
    }
    const proveedor = emisorId ? proveedores.find(p => String(p.identificacion || "").replace(/[^0-9]/g, "") === emisorId) : undefined;
    detalle.proveedorExistente = proveedor ? { id: proveedor.id, nombre: proveedor.nombre } : null;
    return detalle;
  }

  // Detalle completo de un comprobante de la bandeja (se lee del XML guardado) más los datos de su correo.
  app.get("/api/facturas-correo/:id/detalle", requireAuth, async (req, res) => {
    try {
      if (!dbConnected || !pool) return sinBdCorreo(res);
      const idCompania = sessionOf(req).idCompania;
      const id = parseInt(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(404).json({ error: "El comprobante no existe en la bandeja." });
      const [rows] = await pool.query(
        "SELECT id, estado, remitente, asunto, fechaCorreo, idCuentaPagar, motivoDescarte, xml FROM facturas_proveedor_correo WHERE id = ? AND idCompania = ? AND origen = 'CORREO'",
        [id, idCompania]
      );
      const fila = (rows as any[])[0];
      if (!fila) return res.status(404).json({ error: "El comprobante no existe en la bandeja." });
      let detalle: DetalleComprobante;
      try {
        detalle = parsearDetalleComprobante(String(fila.xml || ""));
      } catch (err: any) {
        return res.status(422).json({ error: mensajeErrorPublico(err) || "No se pudo leer el XML del comprobante." });
      }
      await completarDetalleComprobante(detalle, idCompania);
      res.json({
        ...detalle,
        correo: {
          id: fila.id, estado: fila.estado, remitente: fila.remitente, asunto: fila.asunto,
          fechaCorreo: fila.fechaCorreo, idCuentaPagar: fila.idCuentaPagar, motivoDescarte: fila.motivoDescarte
        }
      });
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Detalle de un XML cargado a mano (sin guardarlo): la misma vista que la de la bandeja.
  app.post("/api/comprobantes-recibidos/detalle", requireAuth, async (req, res) => {
    try {
      const xmlTexto = String(req.body?.xmlTexto || "");
      if (!xmlTexto.trim()) return res.status(400).json({ error: "No se recibió contenido de XML." });
      if (Buffer.byteLength(xmlTexto, "utf8") > MAX_XML_BYTES) {
        return res.status(413).json({ error: `El archivo XML es demasiado grande (máximo ${MAX_XML_BYTES / (1024 * 1024)} MB). Un comprobante electrónico pesa unos pocos KB.` });
      }
      let detalle: DetalleComprobante;
      try {
        detalle = parsearDetalleComprobante(xmlTexto);
      } catch (err: any) {
        return res.status(400).json({ error: mensajeErrorPublico(err) || "No se pudo leer el archivo XML." });
      }
      res.json(await completarDetalleComprobante(detalle, sessionOf(req).idCompania));
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.get("/api/facturas-correo/:id/xml", requireAuth, async (req, res) => {
    try {
      if (!dbConnected || !pool) return sinBdCorreo(res);
      const [rows] = await pool.query("SELECT xml FROM facturas_proveedor_correo WHERE id = ? AND idCompania = ?", [parseInt(req.params.id), sessionOf(req).idCompania]);
      const fila = (rows as any[])[0];
      if (!fila) return res.status(404).json({ error: "El comprobante no existe en la bandeja." });
      res.json({ xml: fila.xml });
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Cierra el ciclo de un comprobante: IMPORTADA (con la CxP que creó el importador) o DESCARTADA.
  app.post("/api/facturas-correo/:id/estado", requireAuth, async (req, res) => {
    try {
      if (!exigirAdministradorCxp(req, res, "procesar los comprobantes de la bandeja de correo")) return;
      if (!dbConnected || !pool) return sinBdCorreo(res);
      const idCompania = sessionOf(req).idCompania;
      const { estado, idCuentaPagar, motivoDescarte } = req.body || {};
      if (estado !== "IMPORTADA" && estado !== "DESCARTADA") {
        return res.status(400).json({ error: "Estado inválido: solo IMPORTADA o DESCARTADA." });
      }
      let idCxp: number | null = null;
      if (estado === "IMPORTADA") {
        idCxp = parseInt(idCuentaPagar);
        const [cxpRows] = await pool.query("SELECT id FROM cuentas_pagar WHERE id = ? AND idCompania = ?", [idCxp, idCompania]);
        if ((cxpRows as any[]).length === 0) return res.status(400).json({ error: "Falta la cuenta por pagar asociada al comprobante importado." });
      }
      // Solo avanza desde PENDIENTE: si dos pestañas lo procesan a la vez, la segunda se entera acá.
      const [result] = await pool.query(
        "UPDATE facturas_proveedor_correo SET estado = ?, idCuentaPagar = ?, motivoDescarte = ?, procesadoEn = ? WHERE id = ? AND idCompania = ? AND estado = 'PENDIENTE'",
        [estado, idCxp, estado === "DESCARTADA" ? (String(motivoDescarte || "").slice(0, 500) || null) : null, new Date().toISOString(), parseInt(req.params.id), idCompania]
      );
      if ((result as any).affectedRows !== 1) {
        return res.status(409).json({ error: "Ese comprobante ya había sido procesado." });
      }
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Empresas cuyo buzón se está revisando ahora: el proceso automático y el botón "Revisar correo
  // ahora" no deben abrir dos sesiones IMAP simultáneas (varios proveedores de correo lo rechazan).
  const buzonesEnRevision = new Set<number>();

  // ¿La compra ya está registrada (importada a mano o tecleada)? Mismo criterio que el importador
  // usa para rechazar duplicados: consecutivo del proveedor + su cédula, sin contar anuladas.
  async function buscarCxPExistente(idCompania: number, numeroConsecutivo: string, emisorIdentificacion: string, clave: string): Promise<number | null> {
    if (!numeroConsecutivo && !clave) return null;
    const [rows] = await pool!.query(
      `SELECT c.id FROM cuentas_pagar c JOIN proveedores p ON p.id = c.idProveedor
        WHERE c.idCompania = ? AND c.estado != 'ANULADA'
          AND (c.claveComprobante = ?
               OR (c.numeroFacturaProveedor = ? AND REPLACE(REPLACE(p.identificacion, '-', ''), ' ', '') = ?))
        LIMIT 1`,
      [idCompania, clave, numeroConsecutivo.slice(0, 100), emisorIdentificacion]
    );
    return (rows as any[])[0]?.id ?? null;
  }

  // Una nota de crédito ya aplicada (se identifica por su clave) entra a la bandeja ya IMPORTADA,
  // apuntando a la cuenta que rebajó.
  async function buscarNotaCreditoExistente(idCompania: number, clave: string): Promise<number | null> {
    if (!clave) return null;
    const [rows] = await pool!.query("SELECT idCuentaPagar FROM cxp_notas_credito WHERE idCompania = ? AND claveComprobante = ? LIMIT 1", [idCompania, clave]);
    return (rows as any[])[0]?.idCuentaPagar ?? null;
  }

  async function revisarBuzonEmpresa(idCompania: number, row: any) {
    if (buzonesEnRevision.has(idCompania)) throw new Error("Ya hay una revisión del buzón en curso para esta empresa.");
    buzonesEnRevision.add(idCompania);
    try {
      const empresa = await fetchCompanyById(idCompania);
      let avance: Record<string, AvanceCarpeta> = {};
      try { avance = row.avance ? JSON.parse(row.avance) : {}; } catch { /* ilegible: se relee la ventana, que es recuperable */ }

      const diasHaciaAtras = await parametroEntero("cxp_correo_dias_hacia_atras");
      const resultado = await recolectarComprobantes(configImapDe(row), { avance, identificacionEmpresa: empresa?.identificacion || "", diasHaciaAtras });

      let nuevos = 0;
      let yaRegistrados = 0;
      let falloAlgunGuardado = false;
      for (const c of resultado.comprobantes) {
        try {
          // Una compra que ya está en CxP entra YA importada: queda el rastro del correo pero nadie
          // la ve como pendiente ni puede registrarla dos veces.
          const cxpExistente = c.meta.tipoDocumento === "03"
            ? await buscarNotaCreditoExistente(idCompania, c.meta.clave)
            : await buscarCxPExistente(idCompania, c.meta.numeroConsecutivo, c.meta.emisorIdentificacion, c.meta.clave);
          const ahora = new Date().toISOString();
          const [insert] = await pool!.query(
            `INSERT IGNORE INTO facturas_proveedor_correo
               (idCompania, tipoDocumento, clave, numeroConsecutivo, fechaEmision, emisorNombre, emisorIdentificacion, montoTotal,
                moneda, tipoCambio, remitente, asunto, fechaCorreo, nombreArchivo, xml, estado, idCuentaPagar, procesadoEn, creadoEn)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              idCompania, c.meta.tipoDocumento, c.meta.clave, c.meta.numeroConsecutivo.slice(0, 100), c.meta.fechaEmision.slice(0, 50),
              (c.meta.emisorNombre || "Proveedor sin nombre").slice(0, 150), c.meta.emisorIdentificacion.slice(0, 30), c.meta.total,
              c.meta.moneda.slice(0, 3), c.meta.tipoCambio, c.remitente.slice(0, 255), c.asunto.slice(0, 500), c.fechaCorreo.toISOString(),
              c.nombreArchivo.slice(0, 255), c.xml, cxpExistente ? "IMPORTADA" : "PENDIENTE", cxpExistente, cxpExistente ? ahora : null, ahora
            ]
          );
          // 0 = ya estaba en la bandeja (correo reenviado o buzón releído).
          if ((insert as any).affectedRows === 1) {
            if (cxpExistente) yaRegistrados++; else nuevos++;
          }
        } catch (err: any) {
          falloAlgunGuardado = true;
          console.error(`[CORREO PROVEEDORES] No se pudo guardar el comprobante ${c.meta.clave} de la empresa ${idCompania}:`, err.message || err);
        }
      }

      // El avance solo se guarda si TODO el lote quedó guardado: releer un correo es gratis,
      // saltárselo lo pierde para siempre.
      if (!falloAlgunGuardado && Object.keys(resultado.avance).length > 0) {
        await pool!.query("UPDATE compania_imap_config SET avance = ? WHERE idCompania = ?", [JSON.stringify(resultado.avance), idCompania]);
      }
      for (const f of resultado.carpetasConError) {
        console.error(`[CORREO PROVEEDORES] Empresa ${idCompania}: no se pudo revisar la carpeta "${f.carpeta}": ${f.error}`);
      }
      return {
        nuevos,
        yaRegistrados,
        revisados: resultado.mensajesRevisados,
        descartados: resultado.descartados,
        buzonAlDia: resultado.buzonAlDia,
        carpetasConError: resultado.carpetasConError
      };
    } finally {
      buzonesEnRevision.delete(idCompania);
    }
  }

  app.post("/api/facturas-correo/revisar-ahora", requireAuth, async (req, res) => {
    try {
      if (!exigirAdministradorCxp(req, res, "revisar el buzón de correo de proveedores")) return;
      if (!dbConnected || !pool) return sinBdCorreo(res);
      const idCompania = sessionOf(req).idCompania;
      const row = await cargarImapConfig(idCompania);
      if (!row?.imapHost || !row?.imapUsuario || !row?.imapPasswordCifrado) {
        return res.status(400).json({ error: "Esta empresa no tiene configurado el buzón de correo entrante. Configúrelo en Personalizar → Correo entrante." });
      }
      try {
        res.json(await revisarBuzonEmpresa(idCompania, row));
      } catch (err: any) {
        console.error(`[CORREO PROVEEDORES] Revisión manual fallida para la empresa ${idCompania}:`, err.message || err);
        res.status(err instanceof ParametroFaltanteError ? 503 : 502).json({ error: mensajeErrorPublico(err) || "No se pudo revisar el buzón de correo." });
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  let revisandoCorreos = false;
  // Empresa por empresa: un buzón que falla (credencial vencida, servidor caído) no frena a los demás.
  async function procesarCorreosProveedores() {
    if (!dbConnected || !pool || revisandoCorreos) return;
    revisandoCorreos = true;
    try {
      const [filas] = await pool.query(
        `SELECT i.* FROM compania_imap_config i JOIN companias c ON c.id_compania = i.idCompania
          WHERE i.activo = 1 AND c.estadoSaas = 'ACTIVA'
            AND i.imapHost <> '' AND i.imapUsuario <> '' AND i.imapPasswordCifrado IS NOT NULL
            AND i.verificadaEn IS NOT NULL
            AND i.idCompania <> ?`,
        // La empresa de plataforma no es una clínica: su buzón (si lo tuviera) no se revisa.
        [idCompaniaPlataforma()]
      );
      for (const row of filas as any[]) {
        try {
          const r = await revisarBuzonEmpresa(row.idCompania, row);
          if (r.nuevos > 0 || r.yaRegistrados > 0) {
            console.log(`[CORREO PROVEEDORES] Empresa ${row.idCompania}: ${r.nuevos} comprobante(s) nuevo(s), ${r.yaRegistrados} ya registrado(s) (de ${r.revisados} correo(s)).`);
          }
        } catch (err: any) {
          if (err?.esAutenticacion) {
            // Insistir con credenciales malas puede hacer que el proveedor bloquee la cuenta.
            try {
              await pool.query("UPDATE compania_imap_config SET verificadaEn = NULL WHERE idCompania = ?", [row.idCompania]);
            } catch (errBd: any) {
              console.error(`[CORREO PROVEEDORES] Empresa ${row.idCompania}: no se pudo pausar la revisión:`, errBd?.message || errBd);
            }
            console.warn(`[CORREO PROVEEDORES] Empresa ${row.idCompania}: credenciales rechazadas; se pausa la revisión automática hasta volver a probar la conexión.`);
          } else {
            console.error(`[CORREO PROVEEDORES] Falla revisando el buzón de la empresa ${row.idCompania}: ${err?.message || err}`);
          }
        }
      }
    } catch (err) {
      console.error("[CORREO PROVEEDORES] No se pudo procesar la pasada:", err);
    } finally {
      revisandoCorreos = false;
    }
  }

  // 7. Notification Logs
  app.get("/api/notification-logs", requireAuth, async (req, res) => {
    try {
      const idCompania = sessionOf(req).idCompania;
      if (dbConnected && pool) {
        const [rows] = await pool.query("SELECT * FROM notification_logs WHERE idCompania = ?", [idCompania]);
        res.json(rows);
      } else {
        res.json(localLogs.filter(l => l.idCompania === idCompania));
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/notification-logs", requireAuth, async (req, res) => {
    try {
      const l = req.body;
      l.idCompania = sessionOf(req).idCompania;
      if (dbConnected && pool) {
        const [result] = await pool.query(
          "INSERT INTO notification_logs (idCompania, idCita, tipo, destinatario, asunto, cuerpo, enviadoEn) VALUES (?, ?, ?, ?, ?, ?, ?)",
          [parseInt(l.idCompania), parseInt(l.idCita), l.tipo, l.destinatario, l.asunto, l.cuerpo, l.enviadoEn]
        );
        l.id = (result as any).insertId;
        res.json(l);
      } else {
        l.id = Math.max(0, ...localLogs.map(item => item.id)) + 1;
        localLogs.push(l);
        res.json(l);
      }
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // 8. Real-time notification sending (Cita + Consulta)
  app.post("/api/notifications/send", requireAuth, async (req: express.Request, res: express.Response) => {
    try {
      const body = req.body;
      const idCompania = sessionOf(req).idCompania;

      let company: Company | undefined;
      let smtpConfig: CompaniaSmtpConfig | undefined;

      if (dbConnected && pool) {
        const [companyRows] = await pool.query("SELECT * FROM companias WHERE id_compania = ?", [idCompania]);
        company = (companyRows as any[]).map(row => normalizeRow(row, 'id_compania'))[0];
        const [smtpRows] = await pool.query("SELECT * FROM compania_smtp_config WHERE idCompania = ?", [idCompania]);
        const smtpRow = (smtpRows as any[])[0];
        smtpConfig = smtpRow ? { ...smtpRow, activo: !!smtpRow.activo } : undefined;
      } else {
        company = localCompanies.find(c => c.id === idCompania);
        smtpConfig = localSmtpConfigs.find(s => s.idCompania === idCompania);
      }

      if (!company) {
        return res.status(400).json({ error: "Empresa no encontrada." });
      }
      if (!smtpConfig || !smtpConfig.activo) {
        return res.status(400).json({ error: "Las notificaciones SMTP no están activas para esta empresa." });
      }

      async function fetchPatientById(id: number): Promise<Patient | undefined> {
        if (dbConnected && pool) {
          const [rows] = await pool.query("SELECT * FROM pacientes WHERE id_paciente = ? AND idCompania = ?", [id, idCompania]);
          return (rows as any[]).map(row => normalizeRow(row, 'id_paciente'))[0];
        }
        return localPatients.find(p => p.id === id && p.idCompania === idCompania);
      }

      async function fetchCitaById(id: number): Promise<Cita | undefined> {
        if (dbConnected && pool) {
          // Note: unlike pacientes/consultas, the dynamically-created `citas` table (see CREATE TABLE
          // IF NOT EXISTS citas above) has no `id_cita` column at all -- its real PK is just `id`.
          // Querying "id_cita" here throws "Unknown column 'id_cita'" (verified live), so we only match on `id`.
          const [rows] = await pool.query("SELECT * FROM citas WHERE id = ? AND idCompania = ?", [id, idCompania]);
          return (rows as any[]).map(row => normalizeRow(row, 'id'))[0];
        }
        return localCitas.find(c => c.id === id && c.idCompania === idCompania);
      }

      async function fetchConsultationById(id: number): Promise<Consultation | undefined> {
        if (dbConnected && pool) {
          const [rows] = await pool.query(`SELECT ${CONSULTA_EVAL_SELECT} FROM consultas c ${CONSULTA_EVAL_JOIN} WHERE c.id_consulta = ? AND c.idCompania = ?`, [id, idCompania]);
          const rawRow = (rows as any[])[0];
          if (!rawRow) return undefined;
          const row = normalizeRow(rawRow, 'id_consulta');
          const evaluaciones = reconstruirEvaluaciones(rawRow);
          return {
            ...row,
            ...evaluaciones
          };
        }
        return localConsultations.find(c => c.id === id && c.idCompania === idCompania);
      }

      let rendered;
      const adjuntos: AdjuntoEmail[] = [];
      let idCita: number | null = null;
      let idConsulta: number | null = null;
      let destinatario: string;
      let tipoLog: string;

      if (body.tipo === "CITA") {
        const idPaciente = parseInt(body.patient?.id);
        const idCitaBody = parseInt(body.cita?.id);
        if (!idPaciente || !idCitaBody) {
          return res.status(400).json({ error: "Falta el identificador del paciente o de la cita." });
        }
        const tipoNotif = body.tipoNotif;
        if (tipoNotif !== "CONFIRMACION" && tipoNotif !== "CANCELACION" && tipoNotif !== "MODIFICACION") {
          return res.status(400).json({ error: "tipoNotif inválido." });
        }
        const patient = await fetchPatientById(idPaciente);
        const cita = await fetchCitaById(idCitaBody);
        if (!patient || !cita) {
          return res.status(404).json({ error: "Paciente o cita no encontrados." });
        }
        // Ambos ya están acotados a la empresa de la sesión; además la cita debe ser de ese paciente
        // (si no, el correo de la cita de una persona llegaría a otra).
        if (Number(cita.idPaciente) !== Number(patient.id)) {
          return res.status(400).json({ error: "La cita no pertenece al paciente indicado." });
        }
        const servicioCita = await nombreServicioDeCita(cita.idServicio, idCompania);
        // Confirmación y modificación llevan un enlace de gestión nuevo (el anterior deja de servir); la
        // cancelación no. Sin URL pública configurada (url_publica_app) el correo sale sin enlace.
        const enlaceGestion = tipoNotif === "CANCELACION" ? null : await nuevoEnlaceGestionParaCorreo(cita.id, idCompania);
        // "Antes / Ahora": la fecha previa sale del historial (última reprogramación que dejó la cita como está).
        const fechaAnterior = tipoNotif === "MODIFICACION" ? await fechaAnteriorDeCita({ id: cita.id, idCompania, fechaHora: cita.fechaHora }) : null;
        rendered = renderCitaEmail({ company, patient, cita, tipoNotif, servicio: servicioCita, fechaAnterior, enlaceGestion });
        // .ics para el calendario del paciente: REQUEST crea/actualiza y CANCEL elimina (mismo UID).
        // Si algo falla al generarlo, el correo sale igual sin adjunto.
        try {
          adjuntos.push(adjuntoIcsParaPaciente(cita, {
            nombreClinica: company.nombreComercial,
            servicio: servicioCita,
            cancelar: tipoNotif === "CANCELACION"
          }));
        } catch (err) {
          console.error("No se pudo generar el .ics de la cita:", err);
        }
        idCita = cita.id;
        destinatario = patient.correoElectronico;
        tipoLog = tipoNotif;
      } else if (body.tipo === "CONSULTA") {
        const idPaciente = parseInt(body.patient?.id);
        const idConsultaBody = parseInt(body.consultation?.id);
        if (!idPaciente || !idConsultaBody) {
          return res.status(400).json({ error: "Falta el identificador del paciente o de la consulta." });
        }
        const patient = await fetchPatientById(idPaciente);
        const consultation = await fetchConsultationById(idConsultaBody);
        if (!patient || !consultation) {
          return res.status(404).json({ error: "Paciente o consulta no encontrados." });
        }
        rendered = renderConsultaEmail({ company, patient, consultation });
        // Documento para el paciente: plan e indicaciones para seguir en casa. Si el PDF no se
        // puede generar, el correo sale igual sin adjunto (ver server/pdf.ts).
        const pdfConsulta = await generarPdfDesdeHtml(
          renderConsultaPacientePdf({ company, patient, consultation }),
          `consulta ${consultation.id}`
        );
        if (pdfConsulta) {
          const etiqueta = consultation.tipo === "Fisioterapia" ? "plan-terapia" : "plan-nutricional";
          adjuntos.push({ filename: `${etiqueta}-${consultation.fecha}.pdf`, content: pdfConsulta, contentType: "application/pdf" });
        }
        idConsulta = consultation.id;
        destinatario = patient.correoElectronico;
        tipoLog = "CONSULTA";
      } else {
        return res.status(400).json({ error: "Tipo de notificación inválido." });
      }

      await sendMail(smtpConfig, { to: destinatario, subject: rendered.subject, html: rendered.html, text: rendered.text, attachments: adjuntos });

      const log: any = {
        idCompania,
        idCita,
        idConsulta,
        tipo: tipoLog,
        destinatario,
        asunto: rendered.subject,
        cuerpo: rendered.text,
        enviadoEn: new Date().toISOString()
      };

      if (dbConnected && pool) {
        const [result] = await pool.query(
          "INSERT INTO notification_logs (idCompania, idCita, idConsulta, tipo, destinatario, asunto, cuerpo, enviadoEn) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          [log.idCompania, log.idCita, log.idConsulta, log.tipo, log.destinatario, log.asunto, log.cuerpo, log.enviadoEn]
        );
        log.id = (result as any).insertId;
      } else {
        log.id = Math.max(0, ...localLogs.map(item => item.id), 0) + 1;
        localLogs.push(log);
      }

      res.json(log);
    } catch (err: any) {
      console.error("Error enviando notificación:", err);
      res.status(500).json({ error: mensajeErrorPublico(err) || "No se pudo enviar la notificación." });
    }
  });

  // --- Sincronización con el calendario del teléfono (suscripción ICS por profesional) ---
  // El token (32 bytes aleatorios en hex) ES la credencial de la URL pública; se guarda en
  // usuarios.calendarioToken y nunca viaja en otras respuestas (ver sanitizeUser).

  function urlCalendario(req: express.Request, token: string): string {
    // Con `trust proxy`, req.protocol ya refleja el esquema del cliente.
    const host = req.get("x-forwarded-host") || req.get("host");
    return `${req.protocol}://${host}/api/public/calendario/${token}.ics`;
  }

  async function leerConfigCalendario(idUsuario: number): Promise<{ token: string | null; nombreCompleto: boolean }> {
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT calendarioToken, calendarioNombreCompleto FROM usuarios WHERE id_usuario = ?", [idUsuario]);
      const r = (rows as any[])[0];
      return { token: r?.calendarioToken ?? null, nombreCompleto: !!r?.calendarioNombreCompleto };
    }
    const u: any = localUsers.find(x => x.id === idUsuario);
    return { token: u?.calendarioToken ?? null, nombreCompleto: !!u?.calendarioNombreCompleto };
  }

  function respuestaCalendario(req: express.Request, cfg: { token: string | null; nombreCompleto: boolean }) {
    return cfg.token
      ? { activo: true, url: urlCalendario(req, cfg.token), nombreCompleto: cfg.nombreCompleto }
      : { activo: false, nombreCompleto: cfg.nombreCompleto };
  }

  app.get("/api/mi-calendario", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      if (session.rol === "Contador") return res.status(403).json({ error: "Su rol no tiene acceso a esta sección." });
      res.json(respuestaCalendario(req, await leerConfigCalendario(session.userId)));
    } catch (err: any) {
      console.error("Error leyendo la configuración del calendario:", err);
      res.status(500).json({ error: "No se pudo leer la configuración del calendario." });
    }
  });

  app.post("/api/mi-calendario", requireAuth, async (req, res) => {
    try {
      const session = sessionOf(req);
      if (session.rol === "Contador") return res.status(403).json({ error: "Su rol no tiene acceso a esta sección." });
      const accion = req.body?.accion;
      if (accion !== "generar" && accion !== "regenerar" && accion !== "desactivar") {
        return res.status(400).json({ error: "Acción no válida." });
      }
      const actual = await leerConfigCalendario(session.userId);
      const nombreCompleto = typeof req.body?.nombreCompleto === "boolean" ? req.body.nombreCompleto : actual.nombreCompleto;
      // "generar" conserva el enlace vigente (sirve también para cambiar solo el interruptor de privacidad).
      const token = accion === "desactivar" ? null : accion === "generar" && actual.token ? actual.token : randomBytes(32).toString("hex");

      if (dbConnected && pool) {
        await pool.query("UPDATE usuarios SET calendarioToken = ?, calendarioNombreCompleto = ? WHERE id_usuario = ?", [token, nombreCompleto ? 1 : 0, session.userId]);
      } else {
        const u: any = localUsers.find(x => x.id === session.userId);
        if (u) { u.calendarioToken = token; u.calendarioNombreCompleto = nombreCompleto; }
      }
      res.json(respuestaCalendario(req, { token, nombreCompleto }));
    } catch (err: any) {
      console.error("Error actualizando la configuración del calendario:", err);
      res.status(500).json({ error: "No se pudo actualizar la configuración del calendario." });
    }
  });

  // Límites en memoria, 30 peticiones cada 15 minutos:
  // - por token, para tokens válidos (cada teléfono suscrito consulta su propio enlace);
  // - por IP, solo para peticiones con token inválido o inexistente (anti-enumeración).
  // Así una IP compartida por muchos teléfonos legítimos no bloquea a nadie.
  const CALENDARIO_MAX = 30;
  const CALENDARIO_VENTANA_MS = 15 * 60 * 1000;
  const calendarioLimites = new Map<string, { desde: number; cuenta: number }>();
  function excedeLimiteCalendario(clave: string): boolean {
    const ahora = Date.now();
    if (calendarioLimites.size > 5000) {
      for (const [k, v] of calendarioLimites) if (ahora - v.desde > CALENDARIO_VENTANA_MS) calendarioLimites.delete(k);
    }
    const e = calendarioLimites.get(clave);
    if (!e || ahora - e.desde > CALENDARIO_VENTANA_MS) {
      calendarioLimites.set(clave, { desde: ahora, cuenta: 1 });
      return false;
    }
    e.cuenta += 1;
    return e.cuenta > CALENDARIO_MAX;
  }
  const limiteCalendarioPorIp = (req: express.Request) => excedeLimiteCalendario(`ip:${req.ip || "desconocida"}`);

  // Público, sin sesión: el token de la URL es la credencial. Nunca incluye notas clínicas.
  app.get("/api/public/calendario/:archivo", async (req, res) => {
    try {
      const demasiadas = () => res.status(429).type("text/plain").send("Demasiadas solicitudes.");
      const m = /^([0-9a-f]{64})\.ics$/.exec(req.params.archivo);
      if (!m) {
        if (limiteCalendarioPorIp(req)) return demasiadas();
        return res.status(404).end();
      }
      const token = m[1];

      let user: any;
      if (dbConnected && pool) {
        const [rows] = await pool.query("SELECT * FROM usuarios WHERE calendarioToken = ?", [token]);
        user = (rows as any[]).map(row => normalizeRow(row, "id_usuario"))[0];
      } else {
        user = localUsers.find((u: any) => u.calendarioToken === token);
      }
      // Comparación exacta (la collation de MySQL no distingue mayúsculas), usuario activo y no Contador.
      if (!user || user.calendarioToken !== token || !user.activo || user.rol === "Contador") {
        if (limiteCalendarioPorIp(req)) return demasiadas();
        return res.status(404).end();
      }
      if (excedeLimiteCalendario(`token:${token}`)) return demasiadas();

      const hoy = fechaCR();
      const desde = `${sumarDiasCR(hoy, -30)}T00:00`;
      const hasta = `${sumarDiasCR(hoy, 180)}T23:59`;
      const ahoraLocal = fechaHoraCR().slice(0, 16);

      let nombreClinica = "Consultorio";
      let filas: any[];
      if (dbConnected && pool) {
        const [companyRows] = await pool.query("SELECT nombreComercial FROM companias WHERE id_compania = ?", [user.idCompania]);
        nombreClinica = (companyRows as any[])[0]?.nombreComercial || nombreClinica;
        // Solo se seleccionan columnas necesarias: `notas` queda fuera a propósito.
        const [rows] = await pool.query(
          `SELECT c.id, c.fechaHora, c.duracionMinutos, c.estadoCita, c.tipoVisita, c.direccionDomicilio,
                  p.nombreCompleto AS pacienteNombre, p.telefono AS pacienteTelefono, s.nombre AS servicioNombre
             FROM citas c
             LEFT JOIN pacientes p ON p.id_paciente = c.idPaciente
             LEFT JOIN servicios s ON s.id_servicio = c.idServicio
            WHERE c.idUsuarioNutricionista = ? AND c.idCompania = ?
              AND c.fechaHora >= ? AND c.fechaHora <= ?
              AND NOT (c.estadoCita = 'CANCELADA' AND c.fechaHora < ?)
            ORDER BY c.fechaHora`,
          [user.id, user.idCompania, desde, hasta, ahoraLocal]
        );
        filas = rows as any[];
      } else {
        nombreClinica = localCompanies.find(c => c.id === user.idCompania)?.nombreComercial || nombreClinica;
        filas = localCitas
          .filter(c => c.idUsuarioNutricionista === user.id && c.idCompania === user.idCompania
            && c.fechaHora >= desde && c.fechaHora <= hasta
            && !(c.estadoCita === "CANCELADA" && c.fechaHora < ahoraLocal))
          .map(c => {
            const p = localPatients.find(x => x.id === c.idPaciente);
            const s = c.idServicio ? localServicios.find(x => x.id === c.idServicio) : undefined;
            return { ...c, pacienteNombre: p?.nombreCompleto, pacienteTelefono: p?.telefono, servicioNombre: s?.nombre };
          });
      }

      const ahora = new Date();
      const eventos = filas.map(f => eventoDesdeCita(f, {
        audiencia: "PROFESIONAL",
        nombreClinica,
        servicio: f.servicioNombre,
        nombrePaciente: f.pacienteNombre,
        telefonoPaciente: f.pacienteTelefono,
        nombreCompleto: !!user.calendarioNombreCompleto,
        ahora
      }));

      res.setHeader("Content-Type", "text/calendar; charset=utf-8");
      res.setHeader("Cache-Control", "private, max-age=300");
      res.setHeader("Content-Disposition", 'inline; filename="citas.ics"');
      res.send(generarCalendarioIcs({ nombreCalendario: `Citas - ${nombreClinica}`, eventos }));
    } catch (err: any) {
      console.error("Error generando el calendario ICS:", err);
      res.status(500).end();
    }
  });

  // --- Public Booking Routes (no auth) ---

  // Parámetros de la reserva pública en parametros_sistema. Con BD son obligatorios (si falta uno, el error
  // dice cuál configurar); sin BD no hay tabla de parámetros y rigen los mismos valores del seed de
  // docs/sql/2026-12-11-reservas-correcciones.sql.
  const PARAMETROS_RESERVA_SIN_BD = {
    reserva_publica_citas_max: 10,
    reserva_publica_citas_ventana_seg: 900,
    reserva_publica_disponibilidad_max: 60,
    reserva_publica_disponibilidad_ventana_seg: 60,
    reserva_publica_gestion_max: 120,
    reserva_publica_gestion_ventana_seg: 900,
    reserva_publica_provincia_id_defecto: 1,
    reserva_publica_canton_id_defecto: 101,
    reserva_publica_distrito_id_defecto: 10101,
  } as const;
  async function parametroReservaEntero(clave: keyof typeof PARAMETROS_RESERVA_SIN_BD): Promise<number> {
    return dbConnected && pool ? parametroEntero(clave) : PARAMETROS_RESERVA_SIN_BD[clave];
  }
  async function situacionViviendaPublicaDefecto(): Promise<string> {
    return dbConnected && pool ? parametroRequerido("reserva_publica_situacion_vivienda_defecto") : "SOLO";
  }

  /** true si la IP superó el límite (parametros_sistema) de ese endpoint público; el llamador responde 429. */
  async function reservaPublicaLimitada(req: express.Request, contadores: ContadoresPorIp, tipo: "citas" | "disponibilidad" | "gestion"): Promise<boolean> {
    const max = await parametroReservaEntero(`reserva_publica_${tipo}_max`);
    const ventanaSeg = await parametroReservaEntero(`reserva_publica_${tipo}_ventana_seg`);
    return excedeLimitePorIp(contadores, req.ip || req.socket.remoteAddress || "desconocida", max, ventanaSeg * 1000);
  }
  const ERROR_DEMASIADAS_SOLICITUDES = "Demasiadas solicitudes. Intente de nuevo en unos minutos.";

  /** Un servicio se puede reservar en línea si es del tipo SERVICIO (no ARTICULO) y tiene una duración válida. */
  const servicioReservable = (s: Servicio | undefined | null): s is Servicio =>
    !!s && (s.tipo ?? "SERVICIO") === "SERVICIO" && Number.isInteger(Number(s.duracionMinutos)) && Number(s.duracionMinutos) > 0;

  // Reserva automática por tipo de visita (tinyint en MySQL, boolean en memoria). Sin dato = activa.
  const reservaAutoActiva = (company: Company | undefined, tipoVisita: "CONSULTORIO" | "DOMICILIO"): boolean => {
    if (!company) return true;
    const valor = tipoVisita === "DOMICILIO" ? company.reservaAutoDomicilio : company.reservaAutoConsultorio;
    return valor == null ? true : !!valor;
  };
  // Reservas en línea habilitadas por la empresa para el tipo de visita. Devuelve el mensaje de error (403) o null.
  const errorReservaEnLinea = (company: Company | undefined, tipoVisita: "CONSULTORIO" | "DOMICILIO"): string | null => {
    if (aceptaReservaEnLinea(company?.reservasEnLinea, tipoVisita)) return null;
    if (normalizarReservasEnLinea(company?.reservasEnLinea) === "NINGUNA") return "Esta clínica no está recibiendo reservas en línea.";
    return `Esta clínica no recibe reservas en línea para citas ${tipoVisita === "DOMICILIO" ? "a domicilio" : "en consultorio"}.`;
  };
  const ERROR_SOLO_WHATSAPP = "Esta clínica recibe solicitudes de este tipo de cita por WhatsApp.";
  const ERROR_SERVICIO_INCOMPATIBLE = "El servicio elegido no está disponible para este tipo de cita.";
  // La empresa de plataforma responde igual que una clínica que no existe.
  const ERROR_CLINICA_NO_ENCONTRADA = "Clínica no encontrada.";

  app.get("/api/public/config", (req, res) => {
    res.json({ googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY || "" });
  });

  app.get("/api/public/clinicas", async (req, res) => {
    try {
      let companies: Company[];
      if (dbConnected && pool) {
        // La empresa de plataforma (administración SaaS) nunca se ofrece como clínica.
        const [rows] = await pool.query("SELECT * FROM companias WHERE estadoSaas = 'ACTIVA' AND id_compania <> ?", [idCompaniaPlataforma()]);
        companies = (rows as any[]).map(row => normalizeRow(row, 'id_compania'));
      } else {
        companies = localCompanies.filter(c => c.estadoSaas === "ACTIVA" && !esCompaniaPlataforma(c.id));
      }
      // Términos por perfil: una sola lectura de perfiles_compania (si falla, null para todas).
      const terminosPorPerfil = new Map<string, Company["terminos"]>();
      if (dbConnected && pool) {
        try {
          const [filas] = await pool.query("SELECT perfil, terminoEmpresa, terminoPersona, terminoPersonas FROM perfiles_compania");
          for (const f of filas as any[]) terminosPorPerfil.set(f.perfil, terminosDeFila(f.perfil, f));
        } catch { /* migración sin aplicar: sin términos */ }
      }
      const especialidadesPorPerfil = new Map<string, string[]>();
      for (const perfil of new Set(companies.map(c => c.perfilCompania))) {
        especialidadesPorPerfil.set(perfil, await especialidadesDePerfil(perfil));
      }
      res.json(companies.map(c => ({
        id: c.id,
        ...(terminosPorPerfil.get(c.perfilCompania) ? { terminos: terminosPorPerfil.get(c.perfilCompania) } : {}), // solo Legal
        especialidades: especialidadesPorPerfil.get(c.perfilCompania) ?? [],
        nombreComercial: c.nombreComercial,
        perfilCompania: c.perfilCompania,
        logoUrl: c.logoUrl,
        colorPrimario: c.colorPrimario,
        colorSidebar: c.colorSidebar,
        // Solo lo necesario para la reserva en línea; el resto de la configuración de la empresa no se expone.
        reservasEnLinea: normalizarReservasEnLinea(c.reservasEnLinea),
        reservaAutoConsultorio: c.reservaAutoConsultorio == null ? true : !!c.reservaAutoConsultorio,
        reservaAutoDomicilio: c.reservaAutoDomicilio == null ? true : !!c.reservaAutoDomicilio,
        whatsappReservas: c.whatsappReservas || null,
        mensajeWhatsappReservas: c.mensajeWhatsappReservas || null
      })));
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Perfiles de empresa y su IVA por defecto (para el registro). Solo esos dos campos; sin sesión.
  app.get("/api/public/perfiles-compania", async (_req, res) => {
    try {
      if (!(dbConnected && pool)) return res.json([]);
      const [rows] = await pool.query("SELECT perfil, ivaPorDefecto FROM perfiles_compania ORDER BY perfil");
      res.json((rows as any[]).map(r => ({ perfil: r.perfil, ivaPorDefecto: Number(r.ivaPorDefecto) })));
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.get("/api/public/clinicas/:id/profesionales", async (req, res) => {
    try {
      const idCompania = parseInt(req.params.id);
      if (!(await clinicaPublicaActiva(idCompania))) return res.status(404).json({ error: ERROR_CLINICA_NO_ENCONTRADA });
      let users: any[];
      if (dbConnected && pool) {
        const [rows] = await pool.query("SELECT * FROM usuarios WHERE idCompania = ? AND activo = 1 AND rol <> 'Contador'", [idCompania]);
        users = (rows as any[]).map(row => normalizeRow(row, 'id_usuario'));
      } else {
        users = localUsers.filter(u => u.idCompania === idCompania && u.activo && u.rol !== "Contador");
      }
      res.json(users.map(u => ({
        id: u.id,
        nombre: u.nombre,
        rol: u.rol,
        especialidad: normalizarEspecialidad(u.especialidad),
        aceptaDomicilio: u.ubicacionLat != null && u.ubicacionLng != null
      })));
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.get("/api/public/clinicas/:id/servicios", async (req, res) => {
    try {
      const idCompania = parseInt(req.params.id);
      const compania = await clinicaPublicaActiva(idCompania);
      if (!compania) return res.status(404).json({ error: ERROR_CLINICA_NO_ENCONTRADA });
      let servicios: Servicio[];
      if (dbConnected && pool) {
        // Solo servicios (no artículos de inventario) activos y con duración válida.
        const [rows] = await pool.query("SELECT * FROM servicios WHERE idCompania = ? AND activo = 1 AND tipo = 'SERVICIO' AND duracionMinutos > 0", [idCompania]);
        servicios = (rows as any[]).map(row => normalizeRow(row, 'id_servicio'));
      } else {
        servicios = localServicios.filter(s => s.idCompania === idCompania && s.activo && servicioReservable(s));
      }
      // El IVA de la empresa no se expone: solo el precio final calculado por servicio.
      const ivaDefecto = compania.ivaPorDefecto;
      res.json(servicios.map(s => ({
        id: s.id,
        nombre: s.nombre,
        precio: s.precio,
        precioConIva: precioConIva(s.precio, ivaEfectivo(s, ivaDefecto)),
        duracionMinutos: s.duracionMinutos,
        modalidad: normalizarModalidad(s.modalidad),
        especialidad: normalizarEspecialidad(s.especialidad),
        precioVariable: !!s.precioVariable
      })));
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.get("/api/public/clinicas/:id/pacientes/:identificacion", async (req, res) => {
    try {
      // Sin autenticación: se limita por IP (anti-enumeración de cédulas) y solo se revela
      // el primer nombre, nunca datos de contacto.
      if (excedeLimiteConsultaPaciente(req.ip || req.socket.remoteAddress || "desconocida")) {
        return res.status(429).json({ error: "Demasiadas consultas. Intente de nuevo en unos minutos." });
      }
      const idCompania = parseInt(req.params.id);
      if (!(await clinicaPublicaActiva(idCompania))) return res.status(404).json({ error: ERROR_CLINICA_NO_ENCONTRADA });
      // Se compara normalizado (sin guiones ni espacios, mayúsculas) en ambos lados.
      const identificacion = normalizarIdentificacion(req.params.identificacion);
      // Vacía tras normalizar («-», espacios): no se consulta, para no revelar a un paciente sin cédula.
      if (!identificacion) return res.status(404).json({ error: "Paciente no encontrado." });
      let patient: Patient | undefined;
      if (dbConnected && pool) {
        // Solo pacientes activos: uno inactivo no se revela ni se reutiliza desde la página pública.
        const [rows] = await pool.query(`SELECT * FROM pacientes WHERE idCompania = ? AND activo = 1 AND ${SQL_IDENTIFICACION_NORMALIZADA} = ? ORDER BY id_paciente LIMIT 1`, [idCompania, identificacion]);
        patient = (rows as any[]).map(row => normalizeRow(row, 'id_paciente'))[0];
      } else {
        patient = localPatientPorIdentificacion(idCompania, identificacion);
        if (patient && patient.activo === false) patient = undefined;
      }
      if (!patient) return res.status(404).json({ error: "Paciente no encontrado." });
      res.json({ existe: true, nombre: (patient.nombreCompleto || "").trim().split(/\s+/)[0] || "" });
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.get("/api/public/disponibilidad", async (req, res) => {
    try {
      // Límite por IP (máximo y ventana en parametros_sistema).
      if (await reservaPublicaLimitada(req, disponibilidadPublicaPorIp, "disponibilidad")) {
        return res.status(429).json({ error: ERROR_DEMASIADAS_SOLICITUDES });
      }
      const idUsuario = parseInt(req.query.idUsuario as string);
      const fechaConsulta: unknown = req.query.fecha;
      if (!esFechaValida(fechaConsulta)) return res.status(400).json({ error: "La fecha no es válida. Use el formato AAAA-MM-DD." });
      const fecha: string = fechaConsulta;
      const tipoVisita = (req.query.tipoVisita as string) === "DOMICILIO" ? "DOMICILIO" : "CONSULTORIO";
      if (!idUsuario) return res.status(404).json({ error: "Profesional no encontrado." });

      let user: any;

      if (dbConnected && pool) {
        const [userRows] = await pool.query("SELECT * FROM usuarios WHERE id_usuario = ?", [idUsuario]);
        user = (userRows as any[]).map(row => normalizeRow(row, 'id_usuario'))[0];
      } else {
        user = localUsers.find(u => u.id === idUsuario);
      }
      // Los usuarios de la empresa de plataforma, los inactivos y los Contadores no atienden citas.
      if (!user || esCompaniaPlataforma(user.idCompania) || !user.activo || user.rol === "Contador") {
        return res.status(404).json({ error: "Profesional no encontrado." });
      }
      // La clínica debe estar ACTIVA (carga también sus horarios).
      const company = await clinicaPublicaActiva(user.idCompania);
      if (!company) return res.status(404).json({ error: ERROR_CLINICA_NO_ENCONTRADA });

      const errorReservas = errorReservaEnLinea(company, tipoVisita);
      if (errorReservas) return res.status(403).json({ error: errorReservas });
      if (!reservaAutoActiva(company, tipoVisita)) return res.status(403).json({ error: ERROR_SOLO_WHATSAPP });

      const configReserva = configReservaDe(company);
      const tramos = tramosDelDia(company, fecha, tipoVisita);
      if (tramos.length === 0) return res.json([]);

      let duracionMin = duracionPorTipoVisita(configReserva, tipoVisita);
      let especialidadDelServicio: string | null = null;
      if (req.query.idServicio) {
        const idServicio = parseInt(req.query.idServicio as string);
        let servicio: Servicio | undefined;
        if (dbConnected && pool) {
          const [servicioRows] = await pool.query("SELECT * FROM servicios WHERE id_servicio = ? AND idCompania = ? AND activo = 1", [idServicio, user.idCompania]);
          servicio = (servicioRows as any[]).map(row => normalizeRow(row, 'id_servicio'))[0];
        } else {
          servicio = localServicios.find(s => s.id === idServicio && s.idCompania === user.idCompania && s.activo);
        }
        // Igual que en POST /api/public/citas: el servicio debe existir, estar activo y ser un SERVICIO.
        if (!servicioReservable(servicio)) return res.status(400).json({ error: "Servicio no encontrado o inactivo." });
        if (!servicioCompatible(servicio.modalidad, tipoVisita)) return res.status(400).json({ error: ERROR_SERVICIO_INCOMPATIBLE });
        duracionMin = Number(servicio.duracionMinutos);
        especialidadDelServicio = normalizarEspecialidad(servicio.especialidad);
      }
      // Clínicas con varias especialidades: el profesional y el servicio deben corresponder a la elegida.
      const validacionEspecialidad = validarEspecialidadCita({
        lista: await especialidadesDePerfil(company?.perfilCompania),
        elegida: req.query.especialidad,
        especialidadProfesional: user.especialidad,
        especialidadServicio: especialidadDelServicio
      });
      if ("error" in validacionEspecialidad) return res.status(400).json({ error: validacionEspecialidad.error });

      res.json(await horariosDisponiblesProfesional({ company, user, fecha, tipoVisita, duracionMin, configReserva }));
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  /**
   * Horarios de inicio libres de un profesional en un día para una cita de `duracionMin` minutos: dentro del horario
   * de la clínica, de la ventana de reserva (anticipación mínima y máximo de días), sin bloqueos ni otras citas.
   * `excluirIdCita` omite la ocupación de una cita (la propia, al reprogramarla). Compartido por la disponibilidad
   * pública de reserva y la de gestión de la cita.
   */
  async function horariosDisponiblesProfesional(p: {
    company: Company;
    user: any;
    fecha: string;
    tipoVisita: "CONSULTORIO" | "DOMICILIO";
    duracionMin: number;
    configReserva: ConfigReserva;
    excluirIdCita?: number | null;
  }): Promise<string[]> {
    const { company, user, fecha, tipoVisita, duracionMin, configReserva, excluirIdCita } = p;
    const tramos = tramosDelDia(company, fecha, tipoVisita);
    if (tramos.length === 0) return [];

    let citasDelDia: any[];
    let bloqueosDelDia: CalendarBlock[];
    if (dbConnected && pool) {
      const [citaRows] = await pool.query("SELECT * FROM citas WHERE idUsuarioNutricionista = ? AND idCompania = ? AND fechaHora LIKE ? AND estadoCita <> 'CANCELADA'", [user.id, user.idCompania, `${fecha}%`]);
      citasDelDia = citaRows as any[];
      const [blockRows] = await pool.query("SELECT * FROM calendar_blocks WHERE idUsuarioNutricionista = ? AND idCompania = ?", [user.id, user.idCompania]);
      bloqueosDelDia = blockRows as any[];
    } else {
      citasDelDia = localCitas.filter(c => c.idUsuarioNutricionista === user.id && c.fechaHora.startsWith(fecha) && c.estadoCita !== "CANCELADA");
      bloqueosDelDia = localCalendarBlocks.filter(b => b.idUsuarioNutricionista === user.id);
    }
    if (excluirIdCita != null) citasDelDia = citasDelDia.filter(c => c.id !== excluirIdCita);

    const candidatos = generarSlotsCandidatos(tramos, configReserva.pasoMinutos);
    // Solo horarios dentro de la ventana de reserva (no pasados, con la anticipación mínima y hasta el máximo de días).
    return candidatos.filter(hora => errorVentanaReserva(`${fecha}T${hora}`, configReserva) === null && slotLibre({
      candidatoInicioMin: minutosDesdeMedianoche(hora),
      duracionMin,
      citasDelDia,
      bloqueosDelDia,
      fecha,
      horaCandidato: hora,
      tramos
    }));
  }

  app.post("/api/public/citas", async (req, res) => {
    try {
      // Límite por IP (máximo y ventana en parametros_sistema): es un endpoint anónimo que crea citas y pacientes.
      if (await reservaPublicaLimitada(req, reservasPublicasPorIp, "citas")) {
        return res.status(429).json({ error: ERROR_DEMASIADAS_SOLICITUDES });
      }
      const body = req.body ?? {};
      const idCompania = parseInt(body.idCompania);
      // La clínica debe existir, estar ACTIVA y no ser la empresa de plataforma (404 genérico si no).
      const company = await clinicaPublicaActiva(idCompania);
      if (!company) return res.status(404).json({ error: ERROR_CLINICA_NO_ENCONTRADA });
      const configReserva = configReservaDe(company);
      const idUsuarioNutricionista = parseInt(body.idUsuarioNutricionista);
      const tipoVisita: "CONSULTORIO" | "DOMICILIO" = body.tipoVisita === "DOMICILIO" ? "DOMICILIO" : "CONSULTORIO";
      if (!esFechaHoraValida(body.fechaHora)) return res.status(400).json({ error: "Fecha y hora de la cita inválidas." });
      const fechaHora = body.fechaHora as string;
      if (fechaHoraEsPasada(fechaHora)) return res.status(400).json({ error: "No se puede agendar una cita en una fecha y hora pasada." });
      // Anticipación mínima y máximo de días de adelanto de la clínica (las mismas reglas que la disponibilidad).
      const errorVentana = errorVentanaReserva(fechaHora, configReserva);
      if (errorVentana) return res.status(400).json({ error: errorVentana });
      if (!body.paciente || typeof body.paciente !== "object") return res.status(400).json({ error: "Faltan los datos del paciente." });
      const fecha = fechaHora.split("T")[0];
      const hora = fechaHora.split("T")[1];

      let user: any;
      if (dbConnected && pool) {
        const [userRows] = await pool.query("SELECT * FROM usuarios WHERE id_usuario = ?", [idUsuarioNutricionista]);
        user = (userRows as any[]).map(row => normalizeRow(row, 'id_usuario'))[0];
      } else {
        user = localUsers.find(u => u.id === idUsuarioNutricionista);
      }
      if (!user) return res.status(404).json({ error: "Profesional no encontrado." });
      // El profesional debe pertenecer a la empresa indicada y estar activo.
      if (user.idCompania !== idCompania || !user.activo || user.rol === "Contador") {
        return res.status(400).json({ error: "El profesional seleccionado no está disponible en esta empresa." });
      }

      const errorReservas = errorReservaEnLinea(company, tipoVisita);
      if (errorReservas) return res.status(403).json({ error: errorReservas });
      if (!reservaAutoActiva(company, tipoVisita)) return res.status(403).json({ error: ERROR_SOLO_WHATSAPP });

      // La duración viene del servicio elegido (si el negocio tiene catálogo
      // configurado); si no se eligió servicio, cae a la duración por tipo de
      // visita configurada por la clínica.
      let duracionMinutos = duracionPorTipoVisita(configReserva, tipoVisita);
      let idServicio: number | null = null;
      let especialidadDelServicio: string | null = null;
      if (body.idServicio) {
        idServicio = parseInt(body.idServicio);
        let servicio: Servicio | undefined;
        if (dbConnected && pool) {
          const [servicioRows] = await pool.query("SELECT * FROM servicios WHERE id_servicio = ? AND idCompania = ? AND activo = 1", [idServicio, idCompania]);
          servicio = (servicioRows as any[]).map(row => normalizeRow(row, 'id_servicio'))[0];
        } else {
          servicio = localServicios.find(s => s.id === idServicio && s.idCompania === idCompania && s.activo);
        }
        // Debe existir, estar activo y ser un SERVICIO (no un artículo) con duración válida.
        if (!servicioReservable(servicio)) {
          return res.status(400).json({ error: "Servicio no encontrado o inactivo." });
        }
        if (!servicioCompatible(servicio.modalidad, tipoVisita)) {
          return res.status(400).json({ error: ERROR_SERVICIO_INCOMPATIBLE });
        }
        duracionMinutos = Number(servicio.duracionMinutos);
        especialidadDelServicio = normalizarEspecialidad(servicio.especialidad);
      }

      // Clínicas con varias especialidades: valida la elegida contra profesional y servicio y decide qué se guarda.
      const validacionEspecialidad = validarEspecialidadCita({
        lista: await especialidadesDePerfil(company?.perfilCompania),
        elegida: body.especialidad,
        especialidadProfesional: user.especialidad,
        especialidadServicio: especialidadDelServicio
      });
      if ("error" in validacionEspecialidad) return res.status(400).json({ error: validacionEspecialidad.error });
      const especialidadCitaPublica = validacionEspecialidad.especialidad;
      const citaPublicaConEspecialidad = await columnaExiste("citas", "especialidad");

      let tiempoTrasladoMinutos: number | null = null;
      let datosDomicilio: DatosDomicilio | null = null;
      if (tipoVisita === "DOMICILIO") {
        if (user.ubicacionLat == null || user.ubicacionLng == null) {
          return res.status(400).json({ error: "Este profesional no tiene ubicación configurada para visitas a domicilio." });
        }
        const validacionDomicilio = validarDatosDomicilio(body, { exigirDetalles: true });
        if ("error" in validacionDomicilio) return res.status(400).json({ error: validacionDomicilio.error });
        datosDomicilio = validacionDomicilio.datos;

        // El traslado se calcula desde la cita inmediatamente anterior de ese mismo día: si esa cita fue a
        // domicilio, el especialista viaja desde la ubicación de ese cliente anterior (no desde su base); solo si no
        // hay cita previa a domicilio se usa la ubicación del especialista. La misma función la usa la
        // reprogramación desde el enlace de gestión.
        const traslado = await calcularTrasladoDomicilioPublico({
          profesional: user, idProfesional: idUsuarioNutricionista, fechaHora,
          pacienteLat: datosDomicilio.pacienteLat, pacienteLng: datosDomicilio.pacienteLng
        });
        if (traslado.error) return res.status(traslado.error.status).json({ error: traslado.error.mensaje });
        tiempoTrasladoMinutos = traslado.tiempoTrasladoMinutos;
      }

      const pac = body.paciente;
      let paciente: Patient | undefined;
      let nuevaCita: any;
      // Token (en claro) del enlace de gestión de la cita; null si la migración de autogestión no está aplicada.
      let tokenGestion: string | null = null;
      let esPacienteExistente = false;
      // Ubicación y vivienda que se asignan a un paciente nuevo de la reserva pública (parametros_sistema).
      const ubicacionDefecto = {
        provinciaId: await parametroReservaEntero("reserva_publica_provincia_id_defecto"),
        cantonId: await parametroReservaEntero("reserva_publica_canton_id_defecto"),
        distritoId: await parametroReservaEntero("reserva_publica_distrito_id_defecto"),
        situacionVivienda: await situacionViviendaPublicaDefecto()
      };
      const ERROR_PACIENTE_INACTIVO = "No fue posible registrar la reserva con esos datos. Comuníquese con la clínica.";
      const ERROR_PACIENTE_CON_CITA = "El paciente ya tiene una cita agendada en ese horario. Elija otro horario.";

      // Datos del paciente nuevo (valida formato de correo, teléfono y fecha de nacimiento: 400 si no son válidos).
      const armarPacienteNuevo = (): any => {
        validarDatosPacienteNuevo(pac);
        const fechaNacimiento = pac.fechaNacimiento.trim();
        const nacimiento = new Date(fechaNacimiento);
        const hoy = new Date();
        let edad = hoy.getFullYear() - nacimiento.getFullYear();
        const m = hoy.getMonth() - nacimiento.getMonth();
        if (m < 0 || (m === 0 && hoy.getDate() < nacimiento.getDate())) edad--;
        return {
          idCompania,
          nombreCompleto: pac.nombreCompleto.trim(),
          fechaNacimiento,
          edad: isNaN(edad) ? 0 : edad,
          ocupacion: "",
          correoElectronico: pac.correoElectronico.trim(),
          situacionVivienda: ubicacionDefecto.situacionVivienda,
          tipoIdentificacion: pac.tipoIdentificacion,
          // Tipo 01-04 con cédula válida: solo dígitos; si no, tal cual (la reserva nunca se rechaza por formato).
          identificacion: identificacionParaGuardar(pac.tipoIdentificacion, pac.identificacion),
          telefono: pac.telefono.trim(),
          provinciaId: ubicacionDefecto.provinciaId,
          cantonId: ubicacionDefecto.cantonId,
          distritoId: ubicacionDefecto.distritoId,
          otrasSenas: tipoVisita === "DOMICILIO" ? (body.direccionDomicilio || "") : "",
          diabetes: false,
          hipertension: false,
          gastritis: false,
          estrenimiento: false,
          alergiasAlimentarias: "",
          fracturas: "",
          esguinces: "",
          cirugiasOrtopedicas: "",
          actividadFisica: ""
        };
      };

      // Paciente que ya existe: la reserva anónima no cambia su contacto, así que el correo y el teléfono
      // indicados en el formulario quedan en las notas de la cita para que la clínica los verifique.
      const notasContactoReserva = (): string => {
        const limpiar = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : "");
        const partes = [
          limpiar(pac.correoElectronico, 254) && `correo ${limpiar(pac.correoElectronico, 254)}`,
          limpiar(pac.telefono, 30) && `teléfono ${limpiar(pac.telefono, 30)}`
        ].filter(Boolean);
        return partes.length > 0 ? `Contacto indicado en la reserva: ${partes.join(", ")}.` : "";
      };

      if (dbConnected && pool) {
        // Todo el bloque de re-verificación + inserción va en una sola transacción: sin esto,
        // dos solicitudes casi simultáneas para el mismo horario podían pasar ambas el chequeo
        // de disponibilidad antes de que cualquiera insertara, agendando doble al profesional
        // (condición de carrera "check-then-insert").
        //
        // El lock se toma sobre la fila de `usuarios` del profesional (que siempre existe), NO
        // sobre `citas` — se verificó empíricamente contra esta base (MariaDB 10.4) que un
        // `SELECT ... FOR UPDATE` sobre `citas` con cero filas coincidentes (el caso exacto de
        // dos personas compitiendo por un horario libre) no toma ningún bloqueo de rango/gap:
        // una segunda transacción concurrente pasaba igual, sin esperar. Bloquear una fila que
        // siempre existe evita depender de ese comportamiento de gap-locking.
        const connection = await pool.getConnection();
        try {
          await connection.beginTransaction();

          await connection.query("SELECT id_usuario FROM usuarios WHERE id_usuario = ? FOR UPDATE", [idUsuarioNutricionista]);

          const [citaRows] = await connection.query("SELECT * FROM citas WHERE idUsuarioNutricionista = ? AND fechaHora LIKE ? AND estadoCita <> 'CANCELADA'", [idUsuarioNutricionista, `${fecha}%`]);
          const citasDelDia = citaRows as any[];
          const [blockRows] = await connection.query("SELECT * FROM calendar_blocks WHERE idUsuarioNutricionista = ?", [idUsuarioNutricionista]);
          const bloqueosDelDia = blockRows as any[];

          const libre = slotLibre({
            candidatoInicioMin: minutosDesdeMedianoche(hora),
            duracionMin: duracionMinutos,
            citasDelDia,
            bloqueosDelDia,
            fecha,
            horaCandidato: hora,
            tramos: tramosDelDia(company, fecha, tipoVisita)
          });
          if (!libre) {
            // El release lo hace el finally (antes se liberaba aquí también: doble release).
            await connection.rollback();
            return res.status(409).json({ error: "Ese horario ya no está disponible. Por favor escoja otro." });
          }

          // Buscar o crear paciente por cédula
          // Solo se reutiliza un paciente ACTIVO. Si la cédula pertenece a uno inactivo no se elige ni se
          // crea otro igual (duplicaría la cédula): se rechaza. El FOR UPDATE serializa dos reservas
          // simultáneas del mismo paciente con profesionales distintos (se valida su solape más abajo).
          const [existing] = await connection.query(`SELECT * FROM pacientes WHERE idCompania = ? AND ${SQL_IDENTIFICACION_NORMALIZADA} = ? ORDER BY activo DESC, id_paciente LIMIT 1 FOR UPDATE`, [idCompania, identificacionPublicaNormalizada(pac)]);
          paciente = (existing as any[]).map(row => normalizeRow(row, 'id_paciente'))[0];
          if (paciente && Number((paciente as any).activo) === 0) {
            await connection.rollback();
            return res.status(409).json({ error: ERROR_PACIENTE_INACTIVO });
          }

          if (!paciente) {
            const nuevoPaciente: any = armarPacienteNuevo();

            const [result] = await connection.query(
              "INSERT INTO pacientes (idCompania, nombreCompleto, fechaNacimiento, edad, ocupacion, correoElectronico, situacionVivienda, tipoIdentificacion, identificacion, telefono, provinciaId, cantonId, distritoId, otrasSenas, diabetes, hipertension, gastritis, estrenimiento, alergiasAlimentarias, fracturas, esguinces, cirugiasOrtopedicas, actividadFisica) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
              [
                nuevoPaciente.idCompania, nuevoPaciente.nombreCompleto, nuevoPaciente.fechaNacimiento, nuevoPaciente.edad, nuevoPaciente.ocupacion, nuevoPaciente.correoElectronico, nuevoPaciente.situacionVivienda, nuevoPaciente.tipoIdentificacion, nuevoPaciente.identificacion, nuevoPaciente.telefono, nuevoPaciente.provinciaId, nuevoPaciente.cantonId, nuevoPaciente.distritoId, nuevoPaciente.otrasSenas, 0, 0, 0, 0, nuevoPaciente.alergiasAlimentarias, nuevoPaciente.fracturas, nuevoPaciente.esguinces, nuevoPaciente.cirugiasOrtopedicas, nuevoPaciente.actividadFisica
              ]
            );
            nuevoPaciente.id = (result as any).insertId;
            paciente = nuevoPaciente;
          } else {
            // Paciente existente (endpoint SIN autenticación): NO se modifican su correo ni su teléfono
            // (si no, cualquiera con una cédula podría cambiarlos y recibir sus notificaciones) y solo se
            // completan datos de identificación que estén vacíos (camposVaciosDelPaciente). Las
            // notificaciones de la cita van siempre al correo REGISTRADO; el contacto indicado en el
            // formulario queda en las notas de la cita.
            esPacienteExistente = true;
            const vacios = camposVaciosDelPaciente(paciente, pac);
            const columnas = Object.keys(vacios);
            if (columnas.length > 0) {
              await connection.query(
                `UPDATE pacientes SET ${columnas.map(c => `${c} = ?`).join(", ")} WHERE id_paciente = ? AND idCompania = ?`,
                [...columnas.map(c => vacios[c]), paciente.id, idCompania]
              );
              paciente = { ...paciente, ...vacios };
            }
            // El paciente no puede tener otra cita activa que se solape en el tiempo, con ningún profesional.
            const [citasPacienteRows] = await connection.query("SELECT * FROM citas WHERE idPaciente = ? AND idCompania = ? AND fechaHora LIKE ? AND estadoCita IN ('PROGRAMADA', 'CONFIRMADA')", [paciente.id, idCompania, `${fecha}%`]);
            if (haySolapeCitaPaciente({ candidatoInicioMin: minutosDesdeMedianoche(hora), duracionMin: duracionMinutos, fecha, citasDelPaciente: citasPacienteRows as any[] })) {
              await connection.rollback();
              return res.status(409).json({ error: ERROR_PACIENTE_CON_CITA });
            }
          }

          nuevaCita = {
            idCompania,
            idPaciente: paciente!.id,
            idUsuarioNutricionista,
            idConsulta: null,
            idServicio,
            fechaHora,
            duracionMinutos,
            estadoCita: company.requiereConfirmacionCitas ? "PROGRAMADA" : "CONFIRMADA",
            notas: esPacienteExistente ? notasContactoReserva() : "",
            tipoVisita,
            direccionDomicilio: datosDomicilio?.direccionDomicilio ?? null,
            pacienteLat: datosDomicilio?.pacienteLat ?? null,
            pacienteLng: datosDomicilio?.pacienteLng ?? null,
            tiempoTrasladoMinutos,
            domicilioDetalles: datosDomicilio?.domicilioDetalles ?? null,
            especialidad: especialidadCitaPublica,
            origen: "EN_LINEA"
          };

          const [result] = await connection.query(
            `INSERT INTO citas (idCompania, idPaciente, idUsuarioNutricionista, idConsulta, idServicio, fechaHora, duracionMinutos, estadoCita, notas, tipoVisita, direccionDomicilio, pacienteLat, pacienteLng, tiempoTrasladoMinutos, domicilioDetalles, origen${citaPublicaConEspecialidad ? ", especialidad" : ""}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?${citaPublicaConEspecialidad ? ", ?" : ""})`,
            [nuevaCita.idCompania, nuevaCita.idPaciente, nuevaCita.idUsuarioNutricionista, nuevaCita.idConsulta, nuevaCita.idServicio, nuevaCita.fechaHora, nuevaCita.duracionMinutos, nuevaCita.estadoCita, nuevaCita.notas, nuevaCita.tipoVisita, nuevaCita.direccionDomicilio, nuevaCita.pacienteLat, nuevaCita.pacienteLng, nuevaCita.tiempoTrasladoMinutos, nuevaCita.domicilioDetalles, nuevaCita.origen, ...(citaPublicaConEspecialidad ? [nuevaCita.especialidad] : [])]
          );
          nuevaCita.id = (result as any).insertId;
          await registrarCambioCita({
            conn: connection, idCompania, idCita: nuevaCita.id, anterior: null,
            nuevo: { estadoCita: nuevaCita.estadoCita, fechaHora, idUsuarioNutricionista }, origen: "PACIENTE"
          });
          tokenGestion = await rotarTokenGestion(nuevaCita.id, idCompania, connection);

          await connection.commit();
        } catch (err) {
          await connection.rollback();
          throw err;
        } finally {
          connection.release();
        }
      } else {
        // Modo local (sin MySQL): un solo proceso Node operando sobre arreglos en memoria sin
        // await entre el chequeo y la escritura — no hay ventana real de condición de carrera
        // que una transacción pudiera cerrar aquí.
        const citasDelDia: any[] = localCitas.filter(c => c.idUsuarioNutricionista === idUsuarioNutricionista && c.fechaHora.startsWith(fecha));
        const bloqueosDelDia = localCalendarBlocks.filter(b => b.idUsuarioNutricionista === idUsuarioNutricionista);

        const libre = slotLibre({
          candidatoInicioMin: minutosDesdeMedianoche(hora),
          duracionMin: duracionMinutos,
          citasDelDia,
          bloqueosDelDia,
          fecha,
          horaCandidato: hora,
          tramos: tramosDelDia(company, fecha, tipoVisita)
        });
        if (!libre) {
          return res.status(409).json({ error: "Ese horario ya no está disponible. Por favor escoja otro." });
        }

        paciente = localPatientPorIdentificacion(idCompania, identificacionPublicaNormalizada(pac));
        if (paciente && paciente.activo === false) {
          return res.status(409).json({ error: ERROR_PACIENTE_INACTIVO });
        }

        if (!paciente) {
          const nuevoPaciente: any = armarPacienteNuevo();
          nuevoPaciente.id = Math.max(0, ...localPatients.map(p => p.id)) + 1;
          localPatients.push(nuevoPaciente);
          paciente = nuevoPaciente;
        } else {
          // Igual que en MySQL: no se modifican el correo ni el teléfono, solo se completan datos de identificación vacíos.
          esPacienteExistente = true;
          const vacios = camposVaciosDelPaciente(paciente, pac);
          if (Object.keys(vacios).length > 0) {
            const idx = localPatients.findIndex(p => p.id === paciente!.id);
            if (idx !== -1) localPatients[idx] = { ...localPatients[idx], ...vacios };
            paciente = { ...paciente, ...vacios };
          }
          const citasDelPaciente = localCitas.filter(c => c.idPaciente === paciente!.id && c.idCompania === idCompania && c.fechaHora.startsWith(fecha));
          if (haySolapeCitaPaciente({ candidatoInicioMin: minutosDesdeMedianoche(hora), duracionMin: duracionMinutos, fecha, citasDelPaciente: citasDelPaciente as any[] })) {
            return res.status(409).json({ error: ERROR_PACIENTE_CON_CITA });
          }
        }

        nuevaCita = {
          idCompania,
          idPaciente: paciente!.id,
          idUsuarioNutricionista,
          idConsulta: null,
          idServicio,
          fechaHora,
          duracionMinutos,
          estadoCita: company.requiereConfirmacionCitas ? "PROGRAMADA" : "CONFIRMADA",
          notas: esPacienteExistente ? notasContactoReserva() : "",
          tipoVisita,
          direccionDomicilio: datosDomicilio?.direccionDomicilio ?? null,
          pacienteLat: datosDomicilio?.pacienteLat ?? null,
          pacienteLng: datosDomicilio?.pacienteLng ?? null,
          tiempoTrasladoMinutos,
          domicilioDetalles: datosDomicilio?.domicilioDetalles ?? null,
          especialidad: especialidadCitaPublica,
          origen: "EN_LINEA"
        };
        nuevaCita.id = Math.max(0, ...localCitas.map(c => c.id)) + 1;
        localCitas.push(nuevaCita);
        await registrarCambioCita({
          conn: null, idCompania, idCita: nuevaCita.id, anterior: null,
          nuevo: { estadoCita: nuevaCita.estadoCita, fechaHora, idUsuarioNutricionista }, origen: "PACIENTE"
        });
        tokenGestion = await rotarTokenGestion(nuevaCita.id, idCompania);
      }
      const enlaceGestionCorreo = await enlaceGestionParaCorreo(tokenGestion);

      // Confirmación por correo al cliente y notificación al especialista.
      // Best-effort: un fallo de correo no debe impedir que la cita quede
      // creada, así que los errores solo se registran en consola.
      try {
        let smtpConfig: CompaniaSmtpConfig | undefined;
        if (dbConnected && pool) {
          const [smtpRows] = await pool.query("SELECT * FROM compania_smtp_config WHERE idCompania = ?", [idCompania]);
          const smtpRow = (smtpRows as any[])[0];
          smtpConfig = smtpRow ? { ...smtpRow, activo: !!smtpRow.activo } : undefined;
        } else {
          smtpConfig = localSmtpConfigs.find(s => s.idCompania === idCompania);
        }

        if (company && smtpConfig && smtpConfig.activo) {
          const servicioCita = await nombreServicioDeCita(idServicio, idCompania);
          const correoCliente = renderCitaEmail({ company, patient: paciente!, cita: nuevaCita, tipoNotif: "CONFIRMACION", servicio: servicioCita, profesional: user.nombre, enlaceGestion: enlaceGestionCorreo });
          const correoEspecialista = renderCitaEmailProfesional({ company, professional: user, patient: paciente!, cita: nuevaCita, servicio: servicioCita });

          const adjuntosCliente: AdjuntoEmail[] = [];
          try {
            adjuntosCliente.push(adjuntoIcsParaPaciente(nuevaCita, {
              nombreClinica: company.nombreComercial,
              servicio: await nombreServicioDeCita(idServicio, idCompania),
              cancelar: false
            }));
          } catch (err) {
            console.error("No se pudo generar el .ics de la cita:", err);
          }

          // La confirmación va SOLO al correo registrado del paciente (nunca al escrito en el formulario de un
          // paciente existente); si no tiene correo registrado, no se le envía.
          const correoPaciente = String(paciente!.correoElectronico ?? "").trim();
          if (correoPaciente) {
            await sendMail(smtpConfig, { to: correoPaciente, subject: correoCliente.subject, html: correoCliente.html, text: correoCliente.text, attachments: adjuntosCliente });
          }
          await sendMail(smtpConfig, { to: user.correo, subject: correoEspecialista.subject, html: correoEspecialista.html, text: correoEspecialista.text });

          const enviadoEn = new Date().toISOString();
          const logsAEnviar = [
            ...(correoPaciente ? [{ destinatario: correoPaciente, asunto: correoCliente.subject, cuerpo: correoCliente.text }] : []),
            { destinatario: user.correo, asunto: correoEspecialista.subject, cuerpo: correoEspecialista.text }
          ];
          for (const l of logsAEnviar) {
            if (dbConnected && pool) {
              await pool.query(
                "INSERT INTO notification_logs (idCompania, idCita, tipo, destinatario, asunto, cuerpo, enviadoEn) VALUES (?, ?, ?, ?, ?, ?, ?)",
                [idCompania, nuevaCita.id, "CONFIRMACION", l.destinatario, l.asunto, l.cuerpo, enviadoEn]
              );
            } else {
              localLogs.push({
                id: Math.max(0, ...localLogs.map((item: any) => item.id), 0) + 1,
                idCompania,
                idCita: nuevaCita.id,
                tipo: "CONFIRMACION",
                destinatario: l.destinatario,
                asunto: l.asunto,
                cuerpo: l.cuerpo,
                enviadoEn
              } as any);
            }
          }
        }
      } catch (mailErr: any) {
        console.error("Error enviando correos de confirmación de cita pública:", mailErr);
      }

      // `enlaceGestion` es relativo a la app (el navegador lo completa con su propio origen): se muestra en la pantalla
      // de confirmación y se agrega al mensaje de WhatsApp. Nunca se devuelve el hash guardado.
      res.json({ ...citaParaApi(nuevaCita), ...(tokenGestion ? { enlaceGestion: enlaceGestionRelativo(tokenGestion) } : {}) });
    } catch (err: any) {
      if (err instanceof CitaError) return res.status(err.status).json({ error: mensajeErrorPublico(err) });
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // --- Gestión de la cita por el paciente (enlace /agendar/gestion/<token>; sin sesión) ---
  // El token del enlace es la credencial: se valida su formato antes de consultar, la cita se busca por su hash y
  // cualquier fallo responde un 404 genérico. Solo se devuelven datos mínimos (nunca correo, teléfono, cédula ni notas).
  // Con la autogestión sin migrar responden 503; sin BD funcionan sobre los arreglos en memoria.

  const ERROR_ENLACE_GESTION_INVALIDO = "El enlace no es válido o ya venció. Comuníquese con la clínica.";

  interface ContextoGestionCita {
    cita: any;
    company: Company;
    paciente: Patient;
    profesional: any;
    servicio: Servicio | null;
    config: ConfigReserva;
    evaluacion: EvaluacionAutogestion;
    /** Mensaje (403) si la clínica no recibe reservas en línea de este tipo de visita (apagadas o solo por WhatsApp); null si sí. */
    errorReserva: string | null;
  }

  /** Reservas en línea del tipo de visita de la cita: habilitadas por la clínica y con reserva automática (mismas reglas que POST /api/public/citas). */
  function errorReservaDeGestion(company: Company, tipoVisita: unknown): string | null {
    const tipo: "CONSULTORIO" | "DOMICILIO" = tipoVisita === "DOMICILIO" ? "DOMICILIO" : "CONSULTORIO";
    const errorReservas = errorReservaEnLinea(company, tipo);
    if (errorReservas) return errorReservas;
    return reservaAutoActiva(company, tipo) ? null : ERROR_SOLO_WHATSAPP;
  }

  function evaluarCitaDeGestion(cita: any, config: ConfigReserva, tieneCitaDerivada: boolean): EvaluacionAutogestion {
    return evaluarAutogestionCita({
      estadoCita: String(cita.estadoCita),
      fechaHora: String(cita.fechaHora).slice(0, 16),
      reprogramaciones: Number(cita.reprogramaciones) || 0,
      tieneCitaDerivada,
      config
    });
  }

  /** Motivo por el que la cita no se puede reprogramar desde el enlace (null si sí se puede, activa o cancelada). */
  function motivoNoReprogramarGestion(estadoCita: string, ev: EvaluacionAutogestion): string | null {
    if (esEstadoActivo(estadoCita)) return ev.motivoNoReprogramar;
    if (estadoCita === "CANCELADA" || estadoCita === "NO_ASISTIO") return ev.motivoNoReprogramarDesdeCancelada;
    return "Esta cita ya no se puede reprogramar. Comuníquese con la clínica.";
  }

  /**
   * Abre la cita de un enlace de gestión: autogestión disponible, límite por IP, token con formato válido, cita y
   * clínica activa. Si algo falla ya respondió (503, 429 o 404 genérico) y devuelve null.
   */
  async function abrirGestionCita(req: express.Request, res: express.Response): Promise<ContextoGestionCita | null> {
    if (!(await autogestionLista())) {
      res.status(503).json({ error: MENSAJE_AUTOGESTION_NO_DISPONIBLE });
      return null;
    }
    if (await reservaPublicaLimitada(req, gestionPublicaPorIp, "gestion")) {
      res.status(429).json({ error: ERROR_DEMASIADAS_SOLICITUDES });
      return null;
    }
    const token = req.params.token;
    const cita = esTokenGestionValido(token) ? await citaPorTokenGestion(token) : undefined;
    const company = cita ? await clinicaPublicaActiva(Number(cita.idCompania)) : undefined;
    let paciente: Patient | undefined;
    let profesional: any;
    let servicio: Servicio | null = null;
    if (cita && company) {
      if (dbConnected && pool) {
        const [pRows] = await pool.query("SELECT * FROM pacientes WHERE id_paciente = ? AND idCompania = ?", [cita.idPaciente, company.id]);
        paciente = (pRows as any[]).map(row => normalizeRow(row, "id_paciente"))[0];
        const [uRows] = await pool.query("SELECT * FROM usuarios WHERE id_usuario = ? AND idCompania = ?", [cita.idUsuarioNutricionista, company.id]);
        profesional = (uRows as any[]).map(row => normalizeRow(row, "id_usuario"))[0];
        if (cita.idServicio) {
          const [sRows] = await pool.query("SELECT * FROM servicios WHERE id_servicio = ? AND idCompania = ?", [cita.idServicio, company.id]);
          servicio = (sRows as any[]).map(row => normalizeRow(row, "id_servicio"))[0] ?? null;
        }
      } else {
        paciente = localPatients.find(p => p.id === cita.idPaciente && p.idCompania === company.id);
        profesional = localUsers.find(u => u.id === cita.idUsuarioNutricionista && u.idCompania === company.id);
        if (cita.idServicio) servicio = localServicios.find(s => s.id === cita.idServicio && s.idCompania === company.id) ?? null;
      }
    }
    if (!cita || !company || !paciente || !profesional) {
      res.status(404).json({ error: ERROR_ENLACE_GESTION_INVALIDO });
      return null;
    }
    const config = configReservaDe(company);
    const derivada = await citaDerivadaDe(cita.id, company.id);
    const evaluacion = evaluarCitaDeGestion(cita, config, !!derivada);
    // Reprogramar (y crear la cita nueva desde una cancelada) es reservar: respeta reservasEnLinea y reservaAuto del
    // tipo de visita. Cancelar no se ve afectado.
    const errorReserva = errorReservaDeGestion(company, cita.tipoVisita);
    if (errorReserva) {
      evaluacion.puedeReprogramar = false;
      evaluacion.motivoNoReprogramar = errorReserva;
      evaluacion.puedeReprogramarDesdeCancelada = false;
      evaluacion.motivoNoReprogramarDesdeCancelada = errorReserva;
    }
    return { cita, company, paciente, profesional, servicio, config, evaluacion, errorReserva };
  }

  /**
   * Profesionales a los que el paciente puede mover su cita: activos, de la misma empresa, no Contador y
   * compatibles con la especialidad de la cita. Una visita a domicilio solo se puede mover con el mismo
   * profesional (el traslado depende de su ubicación base; se recalcula para el nuevo horario al reprogramar).
   */
  async function profesionalesElegiblesDeGestion(ctx: ContextoGestionCita): Promise<any[]> {
    const { cita, company, servicio } = ctx;
    let usuarios: any[];
    if (dbConnected && pool) {
      const [rows] = await pool.query("SELECT * FROM usuarios WHERE idCompania = ? AND activo = 1 AND rol <> 'Contador'", [company.id]);
      usuarios = (rows as any[]).map(row => normalizeRow(row, "id_usuario"));
    } else {
      usuarios = localUsers.filter(u => u.idCompania === company.id && u.activo && u.rol !== "Contador");
    }
    if (cita.tipoVisita === "DOMICILIO") usuarios = usuarios.filter(u => u.id === cita.idUsuarioNutricionista);
    const lista = await especialidadesDePerfil(company.perfilCompania);
    return usuarios.filter(u => !("error" in validarEspecialidadCita({
      lista,
      elegida: cita.especialidad,
      especialidadProfesional: u.especialidad,
      especialidadServicio: normalizarEspecialidad(servicio?.especialidad)
    })));
  }

  /**
   * Revalida un horario de reprogramación con los datos leídos dentro de la transacción (o en memoria): entra en el
   * horario de la clínica, no choca con bloqueos ni con otras citas del profesional ni del paciente.
   */
  function validarHorarioGestion(p: {
    company: Company;
    tipoVisita: "CONSULTORIO" | "DOMICILIO";
    fechaHora: string;
    duracionMin: number;
    citasDelDia: any[];
    bloqueosDelDia: any[];
    citasDelPaciente: any[];
    excluirIdCita: number | null;
  }): void {
    const fecha = p.fechaHora.slice(0, 10);
    const hora = p.fechaHora.slice(11, 16);
    const candidatoInicioMin = minutosDesdeMedianoche(hora);
    const libre = slotLibre({
      candidatoInicioMin,
      duracionMin: p.duracionMin,
      citasDelDia: p.citasDelDia.filter(c => c.id !== p.excluirIdCita),
      bloqueosDelDia: p.bloqueosDelDia,
      fecha,
      horaCandidato: hora,
      tramos: tramosDelDia(p.company, fecha, p.tipoVisita)
    });
    if (!libre) throw new CitaError(409, "Ese horario ya no está disponible. Por favor escoja otro.");
    if (haySolapeCitaPaciente({ candidatoInicioMin, duracionMin: p.duracionMin, fecha, citasDelPaciente: p.citasDelPaciente, excluirId: p.excluirIdCita })) {
      throw new CitaError(409, "Ya tiene otra cita agendada en ese horario. Elija otro horario.");
    }
  }

  app.get("/api/public/citas/gestion/:token", async (req, res) => {
    try {
      const ctx = await abrirGestionCita(req, res);
      if (!ctx) return;
      const { cita, company, paciente, profesional, servicio, evaluacion, errorReserva } = ctx;
      res.json({
        // La clínica atiende este tipo de visita solo por WhatsApp: la pantalla ofrece ese botón en vez de reprogramar.
        soloWhatsapp: errorReserva === ERROR_SOLO_WHATSAPP,
        clinica: {
          nombre: company.nombreComercial,
          logoUrl: company.logoUrl || null,
          colorPrimario: company.colorPrimario || null,
          whatsapp: company.whatsappReservas || null
        },
        cita: {
          estadoCita: cita.estadoCita,
          fechaHora: String(cita.fechaHora).slice(0, 16),
          duracionMinutos: Number(cita.duracionMinutos),
          tipoVisita: cita.tipoVisita === "DOMICILIO" ? "DOMICILIO" : "CONSULTORIO",
          profesional: profesional.nombre,
          especialidad: normalizarEspecialidad(cita.especialidad),
          servicio: servicio?.nombre ?? null,
          canceladaPor: cita.canceladaPor ?? null
        },
        paciente: { nombre: (paciente.nombreCompleto || "").trim().split(/\s+/)[0] || "" },
        ...evaluacion
      });
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.get("/api/public/citas/gestion/:token/opciones", async (req, res) => {
    try {
      const ctx = await abrirGestionCita(req, res);
      if (!ctx) return;
      const { cita, evaluacion } = ctx;
      if (!evaluacion.puedeReprogramar && !evaluacion.puedeReprogramarDesdeCancelada) {
        return res.status(409).json({ error: motivoNoReprogramarGestion(cita.estadoCita, evaluacion) });
      }
      const profesionales = await profesionalesElegiblesDeGestion(ctx);
      res.json(profesionales.map(u => ({
        id: u.id,
        nombre: u.nombre,
        especialidad: normalizarEspecialidad(u.especialidad),
        esActual: u.id === cita.idUsuarioNutricionista
      })));
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.get("/api/public/citas/gestion/:token/disponibilidad", async (req, res) => {
    try {
      const ctx = await abrirGestionCita(req, res);
      if (!ctx) return;
      const { cita, company, config, evaluacion } = ctx;
      if (!evaluacion.puedeReprogramar && !evaluacion.puedeReprogramarDesdeCancelada) {
        return res.status(409).json({ error: motivoNoReprogramarGestion(cita.estadoCita, evaluacion) });
      }
      const fecha: unknown = req.query.fecha;
      if (!esFechaValida(fecha)) return res.status(400).json({ error: "La fecha no es válida. Use el formato AAAA-MM-DD." });
      const idUsuario = req.query.idUsuario ? parseInt(req.query.idUsuario as string) : Number(cita.idUsuarioNutricionista);
      const user = (await profesionalesElegiblesDeGestion(ctx)).find(u => u.id === idUsuario);
      if (!user) return res.status(404).json({ error: "Profesional no encontrado." });
      res.json(await horariosDisponiblesProfesional({
        company,
        user,
        fecha,
        tipoVisita: cita.tipoVisita === "DOMICILIO" ? "DOMICILIO" : "CONSULTORIO",
        duracionMin: Number(cita.duracionMinutos),
        configReserva: config,
        excluirIdCita: cita.id
      }));
    } catch (err: any) {
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/public/citas/gestion/:token/cancelar", async (req, res) => {
    try {
      const ctx = await abrirGestionCita(req, res);
      if (!ctx) return;
      const { cita, company, paciente, profesional, config } = ctx;
      if (!ctx.evaluacion.puedeCancelar) return res.status(409).json({ error: ctx.evaluacion.motivoNoCancelar });
      const motivo = validarMotivoCancelacion(req.body?.motivo);
      if ("error" in motivo) return res.status(400).json({ error: motivo.error });

      let citaCancelada: any;
      if (dbConnected && pool) {
        const connection = await pool.getConnection();
        try {
          await connection.beginTransaction();
          // Mismo lock que el resto de las operaciones de agenda (fila del profesional), luego la cita.
          await connection.query("SELECT id_usuario FROM usuarios WHERE id_usuario = ? AND idCompania = ? FOR UPDATE", [cita.idUsuarioNutricionista, company.id]);
          // Sesión gratis de fidelidad: el paciente se bloquea antes que la cita (orden paciente -> cita -> tarjetas).
          if (cita.idTarjetaFidelidadCanje != null) {
            await connection.query("SELECT id_paciente FROM pacientes WHERE id_paciente = ? AND idCompania = ? FOR UPDATE", [cita.idPaciente, company.id]);
          }
          const [rows] = await connection.query("SELECT * FROM citas WHERE id = ? AND idCompania = ? FOR UPDATE", [cita.id, company.id]);
          const actual = (rows as any[])[0];
          // Con la fila bloqueada se revalida (pudo cambiar o cancelarse desde la clínica mientras tanto).
          const ev = actual ? evaluarCitaDeGestion(actual, config, false) : null;
          if (!actual || !ev || !ev.puedeCancelar) {
            await connection.rollback();
            return res.status(409).json({ error: ev?.motivoNoCancelar ?? ERROR_ENLACE_GESTION_INVALIDO });
          }
          // Fidelidad: cancelar una sesión gratis deshace el canje (la tarjeta vuelve a quedar disponible).
          if (actual.idTarjetaFidelidadCanje != null) {
            await fijarUsuarioAuditoria(connection, "paciente (enlace de gestión)");
            await revertirCanjePorCita(connection, { idCompania: company.id, idCita: actual.id, idUsuario: null, motivo: "Cita cancelada por el paciente." });
          }
          await connection.query("UPDATE citas SET estadoCita = 'CANCELADA' WHERE id = ? AND idCompania = ?", [actual.id, company.id]);
          await registrarCambioCita({
            conn: connection, idCompania: company.id, idCita: actual.id,
            anterior: { estadoCita: actual.estadoCita, fechaHora: String(actual.fechaHora), idUsuarioNutricionista: Number(actual.idUsuarioNutricionista) },
            nuevo: { estadoCita: "CANCELADA", fechaHora: String(actual.fechaHora), idUsuarioNutricionista: Number(actual.idUsuarioNutricionista) },
            origen: "PACIENTE", motivoCancelacion: motivo.motivo
          });
          await connection.commit();
          citaCancelada = { ...actual, estadoCita: "CANCELADA" };
        } catch (err) {
          try { await connection.rollback(); } catch { /* conexión ya caída */ }
          throw err;
        } finally {
          connection.release();
        }
      } else {
        const actual: any = localCitas.find(c => c.id === cita.id && c.idCompania === company.id);
        const ev = actual ? evaluarCitaDeGestion(actual, config, false) : null;
        if (!actual || !ev || !ev.puedeCancelar) return res.status(409).json({ error: ev?.motivoNoCancelar ?? ERROR_ENLACE_GESTION_INVALIDO });
        const anterior = { estadoCita: actual.estadoCita, fechaHora: String(actual.fechaHora), idUsuarioNutricionista: Number(actual.idUsuarioNutricionista) };
        actual.estadoCita = "CANCELADA";
        await registrarCambioCita({
          conn: null, idCompania: company.id, idCita: actual.id, anterior,
          nuevo: { ...anterior, estadoCita: "CANCELADA" }, origen: "PACIENTE", motivoCancelacion: motivo.motivo
        });
        citaCancelada = actual;
      }

      // Aviso al profesional y confirmación de la cancelación al paciente (best-effort, como en la reserva).
      await enviarCorreosCita({
        company, paciente, profesional, cita: citaCancelada, tipoNotif: "CANCELACION", eventoProfesional: "CANCELADA", motivoCancelacion: motivo.motivo
      });
      res.json({ ok: true });
    } catch (err: any) {
      if (err instanceof CitaError) return res.status(err.status).json({ error: mensajeErrorPublico(err) });
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  app.post("/api/public/citas/gestion/:token/reprogramar", async (req, res) => {
    try {
      const ctx = await abrirGestionCita(req, res);
      if (!ctx) return;
      const { cita, company, paciente, config } = ctx;
      const estadoActual: string = cita.estadoCita;
      const desdeCancelada = estadoActual === "CANCELADA" || estadoActual === "NO_ASISTIO";
      // Reprogramar es reservar: si la clínica no recibe reservas en línea de este tipo de visita (o solo por
      // WhatsApp), igual que POST /api/public/citas responde 403.
      if (ctx.errorReserva) return res.status(403).json({ error: ctx.errorReserva });
      const motivoNo = motivoNoReprogramarGestion(estadoActual, ctx.evaluacion);
      if (motivoNo) return res.status(409).json({ error: motivoNo });

      const fechaHora: unknown = req.body?.fechaHora;
      if (!esFechaHoraValida(fechaHora)) return res.status(400).json({ error: "Fecha y hora de la cita inválidas." });
      if (fechaHoraEsPasada(fechaHora)) return res.status(400).json({ error: "No se puede agendar una cita en una fecha y hora pasada." });
      const errorVentana = errorVentanaReserva(fechaHora, config);
      if (errorVentana) return res.status(400).json({ error: errorVentana });

      const idUsuarioNuevo = req.body?.idUsuario != null && req.body.idUsuario !== "" ? parseInt(req.body.idUsuario) : Number(cita.idUsuarioNutricionista);
      const profesional = (await profesionalesElegiblesDeGestion(ctx)).find(u => u.id === idUsuarioNuevo);
      if (!profesional) return res.status(400).json({ error: "El profesional seleccionado no está disponible para esta cita." });
      if (!desdeCancelada && String(cita.fechaHora).slice(0, 16) === fechaHora && Number(cita.idUsuarioNutricionista) === profesional.id) {
        return res.status(400).json({ error: "Elija un horario distinto al de su cita actual." });
      }

      const tipoVisita: "CONSULTORIO" | "DOMICILIO" = cita.tipoVisita === "DOMICILIO" ? "DOMICILIO" : "CONSULTORIO";
      const duracionMin = Number(cita.duracionMinutos);
      const fecha = fechaHora.slice(0, 10);
      // Misma regla de estado inicial que POST /api/public/citas: pendiente de confirmar si la clínica lo exige.
      const estadoNuevo = company.requiereConfirmacionCitas ? "PROGRAMADA" : "CONFIRMADA";
      const idCitaConEspecialidad = await columnaExiste("citas", "especialidad");
      let citaResultante: any;
      let tokenNuevo: string | null = null;
      let fechaAnterior: string | null = null;

      // Visita a domicilio (mismo profesional: ver profesionalesElegiblesDeGestion): se recalcula el traslado para el
      // nuevo horario con la misma función que la reserva pública. Antes de la transacción (llama a un servicio
      // externo). undefined = conservar el valor guardado (cita antigua sin coordenadas).
      let tiempoTraslado: number | null | undefined;
      if (tipoVisita === "DOMICILIO" && cita.pacienteLat != null && cita.pacienteLng != null) {
        const traslado = await calcularTrasladoDomicilioPublico({
          profesional, idProfesional: profesional.id, fechaHora,
          pacienteLat: parseFloat(cita.pacienteLat), pacienteLng: parseFloat(cita.pacienteLng), excluirIdCita: cita.id
        });
        if (traslado.error) return res.status(traslado.error.status).json({ error: traslado.error.mensaje });
        tiempoTraslado = traslado.tiempoTrasladoMinutos;
      }

      if (dbConnected && pool) {
        const connection = await pool.getConnection();
        try {
          await connection.beginTransaction();
          await connection.query("SELECT id_usuario FROM usuarios WHERE id_usuario = ? AND idCompania = ? FOR UPDATE", [profesional.id, company.id]);
          const [actualRows] = await connection.query("SELECT * FROM citas WHERE id = ? AND idCompania = ? FOR UPDATE", [cita.id, company.id]);
          const actual = (actualRows as any[])[0];
          // Con la fila bloqueada se revalida el estado, el permiso, el plazo y el máximo (pudieron cambiar mientras tanto).
          // Que una cancelada ya originó otra cita se verifica más abajo, con la fila original bloqueada.
          const motivoActual = actual ? motivoNoReprogramarGestion(actual.estadoCita, evaluarCitaDeGestion(actual, config, false)) : ERROR_ENLACE_GESTION_INVALIDO;
          const cambioDeEstado = !actual || (actual.estadoCita === "CANCELADA" || actual.estadoCita === "NO_ASISTIO") !== desdeCancelada;
          if (cambioDeEstado || motivoActual) {
            await connection.rollback();
            return res.status(409).json({ error: cambioDeEstado ? "La cita cambió mientras la gestionaba. Actualice la página e intente de nuevo." : motivoActual });
          }

          const [citasDiaRows] = await connection.query("SELECT * FROM citas WHERE idUsuarioNutricionista = ? AND idCompania = ? AND fechaHora LIKE ? AND estadoCita <> 'CANCELADA'", [profesional.id, company.id, `${fecha}%`]);
          const [bloqueosRows] = await connection.query("SELECT * FROM calendar_blocks WHERE idUsuarioNutricionista = ? AND idCompania = ?", [profesional.id, company.id]);
          const [citasPacienteRows] = await connection.query("SELECT * FROM citas WHERE idPaciente = ? AND idCompania = ? AND fechaHora LIKE ? AND estadoCita IN ('PROGRAMADA', 'CONFIRMADA')", [actual.idPaciente, company.id, `${fecha}%`]);
          validarHorarioGestion({
            company, tipoVisita, fechaHora, duracionMin,
            citasDelDia: citasDiaRows as any[], bloqueosDelDia: bloqueosRows as any[], citasDelPaciente: citasPacienteRows as any[],
            excluirIdCita: desdeCancelada ? null : actual.id
          });

          if (!desdeCancelada) {
            fechaAnterior = String(actual.fechaHora).slice(0, 16);
            await connection.query(
              `UPDATE citas SET fechaHora = ?, idUsuarioNutricionista = ?, estadoCita = ?${tiempoTraslado !== undefined ? ", tiempoTrasladoMinutos = ?" : ""} WHERE id = ? AND idCompania = ?`,
              [fechaHora, profesional.id, estadoNuevo, ...(tiempoTraslado !== undefined ? [tiempoTraslado] : []), actual.id, company.id]
            );
            await registrarCambioCita({
              conn: connection, idCompania: company.id, idCita: actual.id,
              anterior: { estadoCita: actual.estadoCita, fechaHora: String(actual.fechaHora), idUsuarioNutricionista: Number(actual.idUsuarioNutricionista) },
              nuevo: { estadoCita: estadoNuevo, fechaHora, idUsuarioNutricionista: profesional.id },
              origen: "PACIENTE"
            });
            tokenNuevo = await rotarTokenGestion(actual.id, company.id, connection);
            citaResultante = { ...actual, fechaHora, idUsuarioNutricionista: profesional.id, estadoCita: estadoNuevo, ...(tiempoTraslado !== undefined ? { tiempoTrasladoMinutos: tiempoTraslado } : {}) };
          } else {
            // La cancelada no cambia: nace una cita nueva enlazada, una sola vez (la fila original ya está bloqueada).
            await verificarCitaOrigenReprogramable(connection, actual.id, company.id);
            const [insertado] = await connection.query(
              `INSERT INTO citas (idCompania, idPaciente, idUsuarioNutricionista, idConsulta, idServicio, fechaHora, duracionMinutos, estadoCita, notas, tipoVisita, direccionDomicilio, pacienteLat, pacienteLng, tiempoTrasladoMinutos, domicilioDetalles, idCaso, origen${idCitaConEspecialidad ? ", especialidad" : ""}) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, 'EN_LINEA'${idCitaConEspecialidad ? ", ?" : ""})`,
              [company.id, actual.idPaciente, profesional.id, actual.idServicio ?? null, fechaHora, duracionMin, estadoNuevo, tipoVisita,
               actual.direccionDomicilio ?? null, actual.pacienteLat ?? null, actual.pacienteLng ?? null, tiempoTraslado !== undefined ? tiempoTraslado : (actual.tiempoTrasladoMinutos ?? null), actual.domicilioDetalles ?? null,
               actual.idCaso ?? null, ...(idCitaConEspecialidad ? [actual.especialidad ?? null] : [])]
            );
            const idNueva = (insertado as any).insertId;
            await registrarCambioCita({
              conn: connection, idCompania: company.id, idCita: idNueva, anterior: null,
              nuevo: { estadoCita: estadoNuevo, fechaHora, idUsuarioNutricionista: profesional.id },
              origen: "PACIENTE", idCitaOrigen: actual.id
            });
            tokenNuevo = await rotarTokenGestion(idNueva, company.id, connection);
            citaResultante = {
              ...actual, id: idNueva, fechaHora, idUsuarioNutricionista: profesional.id, estadoCita: estadoNuevo, notas: "", idConsulta: null,
              ...(tiempoTraslado !== undefined ? { tiempoTrasladoMinutos: tiempoTraslado } : {})
            };
          }
          await connection.commit();
        } catch (err) {
          try { await connection.rollback(); } catch { /* conexión ya caída */ }
          throw err;
        } finally {
          connection.release();
        }
      } else {
        // Sin MySQL: un solo proceso sobre arreglos en memoria, sin esperas entre revalidar y escribir.
        const actual: any = localCitas.find(c => c.id === cita.id && c.idCompania === company.id);
        if (!actual) return res.status(404).json({ error: ERROR_ENLACE_GESTION_INVALIDO });
        validarHorarioGestion({
          company, tipoVisita, fechaHora, duracionMin,
          citasDelDia: localCitas.filter(c => c.idUsuarioNutricionista === profesional.id && c.idCompania === company.id && c.fechaHora.startsWith(fecha)),
          bloqueosDelDia: localCalendarBlocks.filter(b => b.idUsuarioNutricionista === profesional.id && b.idCompania === company.id),
          citasDelPaciente: localCitas.filter(c => c.idPaciente === actual.idPaciente && c.idCompania === company.id && c.fechaHora.startsWith(fecha)),
          excluirIdCita: desdeCancelada ? null : actual.id
        });
        if (!desdeCancelada) {
          fechaAnterior = String(actual.fechaHora).slice(0, 16);
          const anterior = { estadoCita: actual.estadoCita, fechaHora: String(actual.fechaHora), idUsuarioNutricionista: Number(actual.idUsuarioNutricionista) };
          actual.fechaHora = fechaHora;
          actual.idUsuarioNutricionista = profesional.id;
          actual.estadoCita = estadoNuevo;
          if (tiempoTraslado !== undefined) actual.tiempoTrasladoMinutos = tiempoTraslado;
          await registrarCambioCita({
            conn: null, idCompania: company.id, idCita: actual.id, anterior,
            nuevo: { estadoCita: estadoNuevo, fechaHora, idUsuarioNutricionista: profesional.id }, origen: "PACIENTE"
          });
          tokenNuevo = await rotarTokenGestion(actual.id, company.id);
          citaResultante = actual;
        } else {
          await verificarCitaOrigenReprogramable(null, actual.id, company.id);
          const nueva: any = {
            idCompania: company.id, idPaciente: actual.idPaciente, idUsuarioNutricionista: profesional.id, idConsulta: null,
            idServicio: actual.idServicio ?? null, fechaHora, duracionMinutos: duracionMin, estadoCita: estadoNuevo, notas: "", tipoVisita,
            direccionDomicilio: actual.direccionDomicilio ?? null, pacienteLat: actual.pacienteLat ?? null, pacienteLng: actual.pacienteLng ?? null,
            tiempoTrasladoMinutos: tiempoTraslado !== undefined ? tiempoTraslado : (actual.tiempoTrasladoMinutos ?? null), domicilioDetalles: actual.domicilioDetalles ?? null,
            idCaso: actual.idCaso ?? null, especialidad: actual.especialidad ?? null, origen: "EN_LINEA"
          };
          nueva.id = Math.max(0, ...localCitas.map(c => c.id)) + 1;
          localCitas.push(nueva);
          await registrarCambioCita({
            conn: null, idCompania: company.id, idCita: nueva.id, anterior: null,
            nuevo: { estadoCita: estadoNuevo, fechaHora, idUsuarioNutricionista: profesional.id }, origen: "PACIENTE", idCitaOrigen: actual.id
          });
          tokenNuevo = await rotarTokenGestion(nueva.id, company.id);
          citaResultante = nueva;
        }
      }

      // Aviso al paciente (con su enlace de gestión nuevo, si hay URL pública) y al profesional. Best-effort.
      await enviarCorreosCita({
        company, paciente, profesional, cita: citaResultante,
        tipoNotif: desdeCancelada ? "CONFIRMACION" : "MODIFICACION",
        eventoProfesional: desdeCancelada ? "NUEVA" : "REPROGRAMADA",
        fechaAnterior, enlaceGestion: await enlaceGestionParaCorreo(tokenNuevo)
      });
      // Si el paciente cambió de profesional, el anterior también se entera: su horario original queda libre.
      const profesionalAnterior = ctx.profesional;
      if (!desdeCancelada && profesionalAnterior && Number(profesionalAnterior.id) !== Number(profesional.id)) {
        await enviarCorreosCita({
          company, paciente, profesional: profesionalAnterior,
          cita: { ...citaResultante, fechaHora: fechaAnterior ?? citaResultante.fechaHora, idUsuarioNutricionista: profesionalAnterior.id, estadoCita: "CANCELADA", tiempoTrasladoMinutos: ctx.cita.tiempoTrasladoMinutos ?? null },
          tipoNotif: "MODIFICACION", eventoProfesional: "CANCELADA", soloProfesional: true,
          motivoCancelacion: "El paciente reprogramó su cita con otro profesional."
        });
      }
      res.json({
        ok: true,
        tipo: desdeCancelada ? "NUEVA" : "REPROGRAMADA",
        estadoCita: estadoNuevo,
        fechaHora,
        // Relativo a la app: el token cambió, así que la pantalla debe seguir con este enlace.
        ...(tokenNuevo ? { enlaceGestion: enlaceGestionRelativo(tokenNuevo) } : {})
      });
    } catch (err: any) {
      if (err instanceof CitaError) return res.status(err.status).json({ error: mensajeErrorPublico(err) });
      res.status(500).json({ error: mensajeErrorPublico(err) });
    }
  });

  // Serve Vite in development, or compiled static files in production
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    // Antes de express.static: dist contiene server.cjs y su mapa, que no deben publicarse.
    app.use(bloquearArchivosInternos);
    app.use(express.static(distPath));
    app.get('*', (req: express.Request, res: express.Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const { cert, key } = obtenerCertificadoHttps();
  https.createServer({ cert, key }, app).listen(PORT, "0.0.0.0", () => {
    console.log(`Servidor HTTPS corriendo en el puerto ${PORT}`);
  });

  // Recordatorios de documentos pendientes (perfil Legal). Solo en producción: el .env de
  // desarrollo apunta a la misma BD, y un `npm run dev` junto a pm2 enviaría cada correo doble.
  if (process.env.NODE_ENV === "production") {
    setTimeout(procesarRecordatoriosCasos, 60_000);
    setInterval(procesarRecordatoriosCasos, 60 * 60_000);
    // Facturas de proveedor por correo: cada 5 min; del otro lado hay un servidor IMAP ajeno y una
    // factura que llega a la bandeja unos minutos después no le cambia el día a nadie.
    setTimeout(procesarCorreosProveedores, 90_000);
    setInterval(procesarCorreosProveedores, 5 * 60_000);
    // Cola de transmisión a Hacienda (comprobantes PENDIENTE / ENVIADA / envío incierto). El
    // intervalo sale de parametros_sistema (hacienda_cola_intervalo_seg) y se relee en cada vuelta.
    baseDeDatosLista.then(() => setTimeout(() => { programarColaHacienda().catch(() => {}); }, 30_000));
    // Integración con el ERP: reintenta sincronizaciones pendientes, refresca estados de cuenta y
    // aplica la suspensión por mora. Intervalo y activación en parametros_sistema (erp_sync_*).
    baseDeDatosLista.then(() => setTimeout(() => { erpServicio.programarJob().catch(() => {}); }, 120_000));
  }
}

startServer().catch((error) => {
  console.error("Failed to start server:", error);
});

