// Prueba de integración de los procedimientos almacenados financieros contra la base de datos real.
//
//   npm run db:probar-procedimientos
//
// Abre UNA transacción, crea sus propios datos temporales (proveedor, servicio, cuentas...), ejecuta cada
// procedimiento —incluidos los casos de error E400/E404/E409/E409P/E503—, comprueba el bloqueo de borrado
// y la bitácora de auditoría, y al final hace SIEMPRE ROLLBACK: los procedimientos no hacen commit, así que
// no queda nada (solo se consumen números de AUTO_INCREMENT). No ejecuta DDL (provocaría un commit implícito).
// Requiere haber corrido antes `npm run db:procedimientos`. Termina con código distinto de 0 si algo falla.

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";
import dotenv from "dotenv";

dotenv.config();

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const USUARIO = "Prueba Integración";

// --- utilidades de fecha (Costa Rica = UTC-6, igual que src/utils/fechaCR.ts) ---
const ymd = d => d.toISOString().slice(0, 10);
const hoy = ymd(new Date(Date.now() - 6 * 3600 * 1000));
const sumarDias = (fecha, dias) => ymd(new Date(new Date(`${fecha}T00:00:00Z`).getTime() + dias * 86400000));
const iso = () => new Date().toISOString();
const unico = () => `${Date.now()}${Math.floor(Math.random() * 1e6)}`;
const clave50 = () => unico().padEnd(50, "7").slice(0, 50);

// --- mini arnés ---
let pasaron = 0;
let fallaron = 0;
let omitidos = 0;
class Omitir extends Error {}

async function caso(nombre, fn) {
  try {
    await fn();
    console.log(`PASS  ${nombre}`);
    pasaron++;
  } catch (err) {
    if (err instanceof Omitir) {
      console.log(`SKIP  ${nombre}: ${err.message}`);
      omitidos++;
      return;
    }
    console.log(`FAIL  ${nombre}\n        ${err.message}`);
    fallaron++;
  }
}

function igual(real, esperado, que) {
  if (real !== esperado) throw new Error(`${que}: se esperaba ${JSON.stringify(esperado)} y fue ${JSON.stringify(real)}`);
}
function casi(real, esperado, que) {
  if (Math.abs(Number(real) - esperado) > 0.00001) throw new Error(`${que}: se esperaba ${esperado} y fue ${real}`);
}
function verdad(condicion, que) {
  if (!condicion) throw new Error(`No se cumple: ${que}`);
}

async function main() {
  const { DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME } = process.env;
  if (!DB_HOST || !DB_USER || !DB_NAME) {
    console.error("ERROR: faltan DB_HOST, DB_USER o DB_NAME en el .env.");
    process.exitCode = 1;
    return;
  }
  const version = JSON.parse(await fs.readFile(path.join(RAIZ, "db", "procedimientos", "version.json"), "utf8")).version;

  const conn = await mysql.createConnection({
    host: DB_HOST, port: Number(DB_PORT) || 3306, user: DB_USER, password: DB_PASSWORD || "", database: DB_NAME,
    charset: "utf8mb4", decimalNumbers: true, dateStrings: true, connectTimeout: 10000
  });

  const q = async (sql, params = []) => (await conn.query(sql, params))[0];
  const llamar = async (nombre, params) => {
    const rs = await q(`CALL ${nombre}(${params.map(() => "?").join(", ")})`, params);
    return Array.isArray(rs) ? rs.filter(Array.isArray) : [];
  };
  const fila = async (nombre, params) => (await llamar(nombre, params))[0][0];
  /** El procedimiento debe fallar con un mensaje que empiece por `prefijo`; se deshace lo que alcanzó a hacer. */
  const esperarError = async (prefijo, fn) => {
    await conn.query("SAVEPOINT caso_error");
    let mensaje = null;
    try {
      await fn();
    } catch (err) {
      mensaje = err.sqlMessage ?? err.message;
    }
    await conn.query("ROLLBACK TO SAVEPOINT caso_error");
    if (mensaje === null) throw new Error(`se esperaba el error «${prefijo}» y no hubo error`);
    if (!mensaje.startsWith(prefijo)) throw new Error(`se esperaba el error «${prefijo}» y fue «${mensaje}»`);
  };

  try {
    // --- versión instalada ---
    const instalada = (await q("SELECT version FROM esquema_procedimientos WHERE id = 1"))[0]?.version;
    if (instalada !== version) {
      console.error(`ERROR: los procedimientos instalados son ${instalada ?? "(ninguno)"} y se esperaba ${version}. Ejecute npm run db:procedimientos.`);
      process.exitCode = 1;
      return;
    }

    await conn.beginTransaction();
    console.log(`Base ${DB_NAME}. Todo se hace dentro de una transacción que se deshace al final.\n`);

    // ======================= datos temporales =======================
    let C; // empresa
    const pk = (await q("SELECT COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'companias' AND COLUMN_KEY = 'PRI' ORDER BY ORDINAL_POSITION LIMIT 1"))[0]?.c;
    if (!pk) throw new Error("No se encontró la llave primaria de companias.");
    await conn.query("SAVEPOINT empresa");
    try {
      const r = await q("INSERT INTO companias (nombreComercial, razonSocial, tipoIdentificacion, identificacion) VALUES (?, ?, '02', ?)", [`ZZ Prueba ${unico()}`, "ZZ Prueba", unico().slice(0, 10)]);
      C = r.insertId;
    } catch {
      await conn.query("ROLLBACK TO SAVEPOINT empresa");
      C = (await q(`SELECT \`${pk}\` AS id FROM companias ORDER BY \`${pk}\` LIMIT 1`))[0]?.id;
      if (!C) throw new Error("No hay ninguna empresa para usar en la prueba.");
      console.log(`AVISO: no se pudo crear una empresa temporal; se usa la empresa ${C} (todo se deshace igual, pero sus cierres fiscales reales podrían alterar los casos de período cerrado).\n`);
    }

    const MEDIO = (await q("SELECT codigo FROM hacienda_catalogos WHERE tipo = 'MEDIO_PAGO' AND activo = 1 ORDER BY orden, codigo LIMIT 1"))[0]?.codigo;
    if (!MEDIO) throw new Error("hacienda_catalogos no tiene medios de pago activos.");
    const IDENT = unico().slice(0, 10);
    const idProveedor = (await q("INSERT INTO proveedores (idCompania, tipoIdentificacion, identificacion, nombre, correo, telefono, direccion, activo, creadoEn) VALUES (?, '02', ?, 'ZZ Proveedor prueba', NULL, NULL, NULL, 1, ?)", [C, IDENT, iso()])).insertId;
    const pacientes = await q("SELECT id_paciente AS id FROM pacientes ORDER BY (idCompania = ?) DESC, id_paciente LIMIT 2", [C]);
    if (pacientes.length === 0) throw new Error("Hace falta al menos un paciente en la base para la prueba de cuentas por cobrar.");
    const pacA = pacientes[0].id;
    const pacB = pacientes[1]?.id ?? null;
    const idServicio = (await q("INSERT INTO servicios (idCompania, nombre, precio, porcentajeIva, duracionMinutos, codigoCabys, unidadMedida, activo, tipo, stock, stockMinimo, costoUnitario, codigoBarras) VALUES (?, 'ZZ Articulo prueba', 100, 13, 0, '1234567890123', 'Unid', 1, 'ARTICULO', 10, 0, 50, NULL)", [C])).insertId;
    await q("INSERT INTO parametros_sistema (clave, valor, descripcion) VALUES ('cxc_medio_pago_saldo_favor', ?, 'prueba') ON DUPLICATE KEY UPDATE valor = VALUES(valor)", [MEDIO]);

    const facturasLibres = (await q("SELECT f.id_factura AS id FROM facturas f LEFT JOIN cuentas_cobrar c ON c.idFactura = f.id_factura WHERE c.id IS NULL ORDER BY f.id_factura DESC LIMIT 20")).map(f => f.id);
    let sintetica = 2000000000;
    const nuevaFactura = () => facturasLibres.shift() ?? ++sintetica;
    let notaSintetica = 2100000000;
    const nuevaNota = () => ++notaSintetica;

    const F_RECIENTE = sumarDias(hoy, -10);
    const F_B = sumarDias(hoy, -400);
    const F_F = sumarDias(hoy, -800);

    const crearCuentaPagar = async ({ fecha = F_RECIENTE, monto = 1000, estado = "PENDIENTE", clave = null, numero = null, iva = 0 } = {}) =>
      (await q(
        "INSERT INTO cuentas_pagar (idCompania, idProveedor, numeroFacturaProveedor, claveComprobante, esServicio, fechaRegistro, fechaVencimiento, plazoDias, montoTotal, saldoPendiente, estado, ivaAcreditable, notas, creadaEn) VALUES (?, ?, ?, ?, 1, ?, ?, 0, ?, ?, ?, ?, NULL, ?)",
        [C, idProveedor, numero, clave, fecha, fecha, monto, monto, estado, iva, iso()]
      )).insertId;
    const crearCuentaCobrar = async ({ idFactura = nuevaFactura(), paciente = pacA, monto = 1000, saldo = monto, estado = "PENDIENTE", fecha = F_RECIENTE } = {}) => {
      const id = (await q(
        "INSERT INTO cuentas_cobrar (idCompania, idFactura, facturaConsecutivo, idPaciente, fechaEmision, fechaVencimiento, plazoDias, montoTotal, saldoPendiente, estado, creadaEn) VALUES (?, ?, 'ZZ-PRUEBA', ?, ?, ?, 30, ?, ?, ?, ?)",
        [C, idFactura, paciente, fecha, sumarDias(fecha, 30), monto, saldo, estado, iso()]
      )).insertId;
      return { id, idFactura };
    };
    const cuentaPagar = async id => (await q("SELECT * FROM cuentas_pagar WHERE id = ?", [id]))[0];
    const cuentaCobrar = async id => (await q("SELECT * FROM cuentas_cobrar WHERE id = ?", [id]))[0];
    const saldoFavor = async id => (await q("SELECT * FROM saldos_favor_clientes WHERE id = ?", [id]))[0];
    const stock = async () => Number((await q("SELECT stock FROM servicios WHERE id_servicio = ?", [idServicio]))[0].stock);

    // ======================= utilidades =======================
    await caso("fn_fmt_monto / fn_iso_ahora", async () => {
      const r = (await q("SELECT fn_fmt_monto(100.50000) AS a, fn_fmt_monto(100.00000) AS b, fn_fmt_monto(0.00500) AS c, fn_iso_ahora() AS d"))[0];
      igual(r.a, "100.5", "100.50000"); igual(r.b, "100", "100.00000"); igual(r.c, "0.005", "0.005");
      verdad(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(r.d), `formato ISO (${r.d})`);
    });

    // ======================= CxP: pagos =======================
    const cuentaA = await crearCuentaPagar();
    let pagoParcial = null;
    let pagoTotal = null;
    await caso("CxP: pago parcial", async () => {
      const r = await fila("sp_cxp_registrar_pago", [C, cuentaA, 400, MEDIO, "ref-1", hoy, hoy, USUARIO]);
      casi(r.saldoPendiente, 600, "saldo"); igual(r.estado, "PENDIENTE", "estado"); igual(r.registradoPor, USUARIO, "registradoPor"); igual(r.fecha, hoy, "fecha");
      pagoParcial = r.idPago;
      const guardado = (await q("SELECT * FROM cxp_pagos WHERE id = ?", [pagoParcial]))[0];
      casi(guardado.monto, 400, "monto guardado"); igual(guardado.registradoPor, USUARIO, "registradoPor guardado"); igual(guardado.anulado, 0, "anulado");
    });
    await caso("CxP: pago con errores", async () => {
      await esperarError("E400|El monto del abono debe ser mayor a cero.", () => llamar("sp_cxp_registrar_pago", [C, cuentaA, 0, MEDIO, null, hoy, hoy, USUARIO]));
      await esperarError("E400|El monto del abono debe ser mayor a cero.", () => llamar("sp_cxp_registrar_pago", [C, cuentaA, -5, MEDIO, null, hoy, hoy, USUARIO]));
      await esperarError("E400|Indique un medio de pago válido", () => llamar("sp_cxp_registrar_pago", [C, cuentaA, 10, "ZZ", null, hoy, hoy, USUARIO]));
      await esperarError("E400|Fecha del pago: La fecha no puede ser futura.", () => llamar("sp_cxp_registrar_pago", [C, cuentaA, 10, MEDIO, null, sumarDias(hoy, 1), hoy, USUARIO]));
      await esperarError("E400|Fecha del pago: La fecha debe tener el formato", () => llamar("sp_cxp_registrar_pago", [C, cuentaA, 10, MEDIO, null, "2026-02-30", hoy, USUARIO]));
      await esperarError("E400|La fecha del pago no puede ser anterior a la fecha de la factura", () => llamar("sp_cxp_registrar_pago", [C, cuentaA, 10, MEDIO, null, sumarDias(hoy, -30), hoy, USUARIO]));
      await esperarError("E400|El abono (₡5000) no puede superar el saldo pendiente (₡600)", () => llamar("sp_cxp_registrar_pago", [C, cuentaA, 5000, MEDIO, null, hoy, hoy, USUARIO]));
      await esperarError("E400|El abono admite como máximo 2 decimales.", () => llamar("sp_cxp_registrar_pago", [C, cuentaA, 100.123, MEDIO, null, hoy, hoy, USUARIO]));
      await esperarError("E404|Cuenta por pagar no encontrada.", () => llamar("sp_cxp_registrar_pago", [C, 2147483000, 10, MEDIO, null, hoy, hoy, USUARIO]));
      await esperarError("E404|Cuenta por pagar no encontrada.", () => llamar("sp_cxp_registrar_pago", [C + 999999, cuentaA, 10, MEDIO, null, hoy, hoy, USUARIO]));
    });
    await caso("CxP: el pago por el saldo cancela la cuenta y una cuenta pagada no admite más", async () => {
      const r = await fila("sp_cxp_registrar_pago", [C, cuentaA, 600, MEDIO, null, hoy, hoy, USUARIO]);
      casi(r.saldoPendiente, 0, "saldo"); igual(r.estado, "PAGADA", "estado"); pagoTotal = r.idPago;
      await esperarError("E400|Esta cuenta ya está pagada.", () => llamar("sp_cxp_registrar_pago", [C, cuentaA, 1, MEDIO, null, hoy, hoy, USUARIO]));
    });
    await caso("CxP: anular un pago devuelve el saldo (y valida)", async () => {
      await esperarError("E400|Indique el motivo de la anulación", () => llamar("sp_cxp_anular_pago", [C, cuentaA, pagoTotal, "abc", USUARIO]));
      await esperarError("E404|Pago no encontrado en esta cuenta.", () => llamar("sp_cxp_anular_pago", [C, cuentaA, 2147483000, "motivo válido", USUARIO]));
      const [cuenta, pago] = await llamar("sp_cxp_anular_pago", [C, cuentaA, pagoTotal, "Pago duplicado", USUARIO]);
      casi(cuenta[0].saldoPendiente, 600, "saldo"); igual(cuenta[0].estado, "PENDIENTE", "estado");
      igual(pago[0].anulado, 1, "pago anulado"); igual(pago[0].anuladoPor, USUARIO, "anuladoPor"); igual(pago[0].motivoAnulacion, "Pago duplicado", "motivo");
      await esperarError("E400|Ese pago ya está anulado.", () => llamar("sp_cxp_anular_pago", [C, cuentaA, pagoTotal, "Pago duplicado", USUARIO]));
    });

    // ======================= CxP: anular la cuenta =======================
    const cuentaB = await crearCuentaPagar({ fecha: F_B, numero: "F-ZZ-1" });
    const claveCorreoB = clave50();
    await q("INSERT INTO cuentas_pagar_lineas (idCuentaPagar, idServicio, nombre, cantidad, costoUnitario) VALUES (?, ?, 'ZZ Articulo prueba', 4, 50)", [cuentaB, idServicio]);
    await q("INSERT INTO facturas_proveedor_correo (idCompania, tipoDocumento, clave, fechaCorreo, xml, estado, idCuentaPagar, creadoEn) VALUES (?, '01', ?, ?, '<x/>', 'IMPORTADA', ?, ?)", [C, claveCorreoB, iso(), cuentaB, iso()]);
    await q("INSERT INTO cierres_fiscales (idCompania, tipo, periodo, datos, creadoPor, creadoEn) VALUES (?, 'D104', ?, '{}', NULL, ?)", [C, F_B.slice(0, 7), iso()]);
    await caso("fn_periodo_fiscal_cerrado", async () => {
      igual((await q("SELECT fn_periodo_fiscal_cerrado(?, ?) AS t", [C, F_B]))[0].t, "D104", "mes cerrado");
      igual((await q("SELECT fn_periodo_fiscal_cerrado(?, ?) AS t", [C, hoy]))[0].t, null, "mes abierto");
    });
    await caso("CxP: anular cuenta en período cerrado exige confirmación (E409P)", async () => {
      await esperarError(`E409P|D104|${F_B.slice(0, 7)}`, () => llamar("sp_cxp_anular", [C, cuentaB, "Factura duplicada", 0, USUARIO]));
    });
    await caso("CxP: anular cuenta devuelve inventario, anula abonos y regresa el correo a PENDIENTE", async () => {
      const abono = await fila("sp_cxp_registrar_pago", [C, cuentaB, 100, MEDIO, null, hoy, hoy, USUARIO]);
      const antes = await stock();
      const r = await fila("sp_cxp_anular", [C, cuentaB, "Factura duplicada", 1, USUARIO]);
      igual(r.bandejaRestaurada, 1, "bandeja restaurada"); igual(r.periodoCerradoTipo, "D104", "aviso de período"); igual(r.periodoCerradoPeriodo, F_B.slice(0, 7), "período");
      casi(await stock(), antes - 4, "stock");
      const mov = await q("SELECT * FROM movimientos_inventario WHERE idServicio = ? AND tipo = 'DEVOLUCION_COMPRA'", [idServicio]);
      igual(mov.length, 1, "movimientos de inventario"); casi(mov[0].cantidad, -4, "cantidad del movimiento"); igual(mov[0].creadoPor, USUARIO, "creadoPor del movimiento");
      const cuenta = await cuentaPagar(cuentaB);
      igual(cuenta.estado, "ANULADA", "estado"); casi(cuenta.saldoPendiente, 0, "saldo"); igual(cuenta.anuladaPor, USUARIO, "anuladaPor"); igual(cuenta.motivoAnulacion, "Factura duplicada", "motivo");
      igual((await q("SELECT anulado FROM cxp_pagos WHERE id = ?", [abono.idPago]))[0].anulado, 1, "abono anulado");
      const correo = (await q("SELECT estado, idCuentaPagar FROM facturas_proveedor_correo WHERE clave = ? AND idCompania = ?", [claveCorreoB, C]))[0];
      igual(correo.estado, "PENDIENTE", "correo"); igual(correo.idCuentaPagar, null, "correo sin cuenta");
      await esperarError("E400|Esta cuenta ya está anulada.", () => llamar("sp_cxp_anular", [C, cuentaB, "Otra vez", 1, USUARIO]));
    });
    await caso("CxP: anular con stock insuficiente (E409|STOCK) y con notas de crédito aplicadas", async () => {
      const cuentaC = await crearCuentaPagar();
      await q("INSERT INTO cuentas_pagar_lineas (idCuentaPagar, idServicio, nombre, cantidad, costoUnitario) VALUES (?, ?, 'ZZ Articulo prueba', 99, 50)", [cuentaC, idServicio]);
      await esperarError("E409|STOCK|ZZ Articulo prueba|6|99", () => llamar("sp_cxp_anular", [C, cuentaC, "Sin stock", 0, USUARIO]));
      const cuentaD = await crearCuentaPagar();
      await q("INSERT INTO cxp_notas_credito (idCompania, idCuentaPagar, claveComprobante, numeroComprobante, fecha, montoTotal, ivaAcreditable, montoAplicado, saldoAFavor, creadaEn) VALUES (?, ?, ?, 'NC-Z', ?, 10, 0, 10, 0, ?)", [C, cuentaD, clave50(), hoy, iso()]);
      await esperarError("E400|NC_APLICADAS", () => llamar("sp_cxp_anular", [C, cuentaD, "Con nota", 0, USUARIO]));
      await esperarError("E404|Cuenta por pagar no encontrada.", () => llamar("sp_cxp_anular", [C, 2147483000, "No existe", 0, USUARIO]));
    });

    // ======================= CxP: notas de crédito del proveedor =======================
    const claveRef = clave50();
    const cuentaE = await crearCuentaPagar({ clave: claveRef, iva: 130 });
    const nc = (extra = {}) => {
      const p = { correo: null, ident: IDENT, ref: claveRef, consecutivo: "X", clave: clave50(), numero: "NC-1", fecha: hoy, monto: 300, iva: 39, confirmar: 0, ...extra };
      return fila("sp_cxp_aplicar_nota_credito", [C, p.correo, p.ident, p.ref, p.consecutivo, p.clave, p.numero, p.fecha, p.monto, p.iva, p.confirmar, USUARIO]);
    };
    const claveNota1 = clave50();
    await caso("CxP: nota de crédito parcial rebaja el saldo y guarda el IVA", async () => {
      const r = await nc({ clave: claveNota1 });
      casi(r.montoAplicado, 300, "aplicado"); casi(r.saldoAFavor, 0, "saldo a favor"); casi(r.nuevoSaldo, 700, "nuevo saldo"); igual(r.idCuentaPagar, cuentaE, "cuenta");
      igual(r.idProveedor, idProveedor, "proveedor");
      const nota = (await q("SELECT * FROM cxp_notas_credito WHERE idCompania = ? AND claveComprobante = ?", [C, claveNota1]))[0];
      casi(nota.ivaAcreditable, 39, "IVA de la nota"); igual(nota.fecha, hoy, "fecha");
      const cuenta = await cuentaPagar(cuentaE);
      casi(cuenta.saldoPendiente, 700, "saldo guardado"); igual(cuenta.estado, "PENDIENTE", "estado");
    });
    await caso("CxP: nota de crédito mayor al saldo deja saldo a favor y cancela la cuenta", async () => {
      const r = await nc({ monto: 900, numero: "NC-2" });
      casi(r.montoAplicado, 700, "aplicado"); casi(r.saldoAFavor, 200, "saldo a favor"); casi(r.nuevoSaldo, 0, "nuevo saldo");
      igual((await cuentaPagar(cuentaE)).estado, "PAGADA", "estado");
    });
    await caso("CxP: nota de crédito con errores", async () => {
      await esperarError("E409|NOTA_DUPLICADA", () => nc({ clave: claveNota1 }));
      await esperarError("E400|SIN_PROVEEDOR", () => nc({ ident: "99999999999" }));
      await esperarError("E404|SIN_FACTURA", () => nc({ ref: clave50(), consecutivo: "NO-EXISTE" }));
      await esperarError("E404|El comprobante no existe en la bandeja.", () => nc({ correo: 2147483000 }));
      await esperarError("E400|La nota de crédito no trae una clave válida", () => nc({ clave: "" }));
      await esperarError("E400|El XML trae una fecha de emisión inválida.", () => nc({ fecha: "2026-13-45" }));
      await esperarError(`E409P|D104|${F_B.slice(0, 7)}`, () => nc({ fecha: F_B }));
      const idYaProcesado = (await q("INSERT INTO facturas_proveedor_correo (idCompania, tipoDocumento, clave, fechaCorreo, xml, estado, creadoEn) VALUES (?, '03', ?, ?, '<x/>', 'IMPORTADA', ?)", [C, clave50(), iso(), iso()])).insertId;
      await esperarError("E409|Ese comprobante ya había sido procesado.", () => nc({ correo: idYaProcesado }));
      const cuentaAnulada = await crearCuentaPagar({ estado: "ANULADA", clave: clave50() });
      const claveAnulada = (await cuentaPagar(cuentaAnulada)).claveComprobante;
      await esperarError("E400|La factura original está anulada", () => nc({ ref: claveAnulada }));
    });
    await caso("CxP: nota de crédito en período cerrado con confirmación, y marca la bandeja como IMPORTADA", async () => {
      const r1 = await nc({ fecha: F_B, confirmar: 1, numero: "NC-3" });
      igual(r1.periodoCerradoTipo, "D104", "aviso de período");
      const claveCorreo = clave50();
      const idCorreo = (await q("INSERT INTO facturas_proveedor_correo (idCompania, tipoDocumento, clave, fechaCorreo, xml, estado, creadoEn) VALUES (?, '03', ?, ?, '<x/>', 'PENDIENTE', ?)", [C, claveCorreo, iso(), iso()])).insertId;
      await nc({ correo: idCorreo, numero: "NC-4" });
      const correo = (await q("SELECT estado, idCuentaPagar FROM facturas_proveedor_correo WHERE id = ?", [idCorreo]))[0];
      igual(correo.estado, "IMPORTADA", "estado del correo"); igual(correo.idCuentaPagar, cuentaE, "cuenta del correo");
    });

    // ======================= CxP: bienes de capital =======================
    let categoria = (await q("SELECT id FROM activos_categorias WHERE activo = 1 ORDER BY orden, id LIMIT 1"))[0]?.id;
    if (!categoria) categoria = (await q("INSERT INTO activos_categorias (nombre, tasaDepreciacionAnual, activo, orden) VALUES ('ZZ Prueba', 10, 1, 999)")).insertId;
    const cuentaG = await crearCuentaPagar();
    await caso("CxP: clasificar como bien de capital y quitar la clasificación", async () => {
      const r = await fila("sp_cxp_clasificar_bien", [C, cuentaG, 1, categoria, "", 0, USUARIO]);
      igual(r.periodoDepreciacionCerrado, null, "sin período cerrado");
      const c = await cuentaPagar(cuentaG);
      igual(c.esBienCapital, 1, "esBienCapital"); igual(c.idCategoriaActivo, categoria, "categoría"); igual(String(c.fechaInicioUso).slice(0, 10), F_RECIENTE, "fecha de inicio de uso por omisión");
      await fila("sp_cxp_clasificar_bien", [C, cuentaG, 0, null, null, 0, USUARIO]);
      const d = await cuentaPagar(cuentaG);
      igual(d.esBienCapital, 0, "esBienCapital quitado"); igual(d.idCategoriaActivo, null, "categoría quitada"); igual(d.fechaInicioUso, null, "fecha quitada");
    });
    await caso("CxP: clasificar con errores", async () => {
      await esperarError("E400|Seleccione una categoría de activo válida y activa", () => llamar("sp_cxp_clasificar_bien", [C, cuentaG, 1, 2147483000, "", 0, USUARIO]));
      await esperarError("E400|Seleccione una categoría de activo válida y activa", () => llamar("sp_cxp_clasificar_bien", [C, cuentaG, 1, null, "", 0, USUARIO]));
      await esperarError("E400|La fecha de inicio de uso debe tener el formato", () => llamar("sp_cxp_clasificar_bien", [C, cuentaG, 1, categoria, "2026-02-30", 0, USUARIO]));
      await esperarError("E400|La fecha de inicio de uso debe tener el formato", () => llamar("sp_cxp_clasificar_bien", [C, cuentaG, 1, categoria, "hoy", 0, USUARIO]));
      await esperarError("E400|Una cuenta anulada no se puede clasificar.", () => llamar("sp_cxp_clasificar_bien", [C, cuentaB, 1, categoria, "", 0, USUARIO]));
      await esperarError("E404|Cuenta por pagar no encontrada.", () => llamar("sp_cxp_clasificar_bien", [C, 2147483000, 1, categoria, "", 0, USUARIO]));
    });
    await caso("CxP: clasificar un bien que afecta un D-101 cerrado (E409P|BIEN)", async () => {
      const anioF = F_F.slice(0, 4);
      const cuentaF = await crearCuentaPagar({ fecha: F_F });
      await q("INSERT INTO cierres_fiscales (idCompania, tipo, periodo, datos, creadoPor, creadoEn) VALUES (?, 'D101', ?, '{}', NULL, ?)", [C, anioF, iso()]);
      await esperarError(`E409P|BIEN|${anioF}`, () => llamar("sp_cxp_clasificar_bien", [C, cuentaF, 1, categoria, "", 0, USUARIO]));
      const r = await fila("sp_cxp_clasificar_bien", [C, cuentaF, 1, categoria, "", 1, USUARIO]);
      igual(r.periodoDepreciacionCerrado, anioF, "aviso del D-101");
      igual((await cuentaPagar(cuentaF)).esBienCapital, 1, "clasificada con confirmación");
    });

    // ======================= CxC: abonos =======================
    const cxcX = await crearCuentaCobrar();
    await caso("CxC: abono parcial y total", async () => {
      const r = await fila("sp_cxc_registrar_pago", [C, cxcX.id, 300, MEDIO, "ref", hoy, hoy, USUARIO]);
      casi(r.saldoPendiente, 700, "saldo"); igual(r.estado, "PENDIENTE", "estado"); igual(r.registradoPor, USUARIO, "registradoPor");
      const t = await fila("sp_cxc_registrar_pago", [C, cxcX.id, 700, MEDIO, null, hoy, hoy, USUARIO]);
      casi(t.saldoPendiente, 0, "saldo final"); igual(t.estado, "PAGADA", "estado final");
      await esperarError("E400|Esta cuenta ya está pagada.", () => llamar("sp_cxc_registrar_pago", [C, cxcX.id, 1, MEDIO, null, hoy, hoy, USUARIO]));
    });
    await caso("CxC: abono con errores", async () => {
      const c = await crearCuentaCobrar();
      await esperarError("E400|El monto del abono debe ser mayor a cero.", () => llamar("sp_cxc_registrar_pago", [C, c.id, 0, MEDIO, null, hoy, hoy, USUARIO]));
      await esperarError("E400|Indique un medio de pago válido", () => llamar("sp_cxc_registrar_pago", [C, c.id, 10, "", null, hoy, hoy, USUARIO]));
      await esperarError("E400|Fecha del abono: La fecha no puede ser futura.", () => llamar("sp_cxc_registrar_pago", [C, c.id, 10, MEDIO, null, sumarDias(hoy, 1), hoy, USUARIO]));
      await esperarError("E400|Fecha del abono: La fecha no puede ser anterior a la fecha de la factura", () => llamar("sp_cxc_registrar_pago", [C, c.id, 10, MEDIO, null, sumarDias(F_RECIENTE, -5), hoy, USUARIO]));
      await esperarError("E400|El abono (₡5000) no puede superar el saldo pendiente (₡1000)", () => llamar("sp_cxc_registrar_pago", [C, c.id, 5000, MEDIO, null, hoy, hoy, USUARIO]));
      await esperarError("E400|El abono admite como máximo 2 decimales.", () => llamar("sp_cxc_registrar_pago", [C, c.id, 10.555, MEDIO, null, hoy, hoy, USUARIO]));
      await esperarError("E404|Cuenta por cobrar no encontrada.", () => llamar("sp_cxc_registrar_pago", [C, 2147483000, 10, MEDIO, null, hoy, hoy, USUARIO]));
      const anulada = await crearCuentaCobrar({ estado: "ANULADA", saldo: 0 });
      await esperarError("E400|Esta cuenta ya está anulada.", () => llamar("sp_cxc_registrar_pago", [C, anulada.id, 10, MEDIO, null, hoy, hoy, USUARIO]));
    });

    // ======================= CxC: anular factura y saldo a favor =======================
    const cxcY = await crearCuentaCobrar();
    let idSaldoAnulacion = null;
    await caso("CxC: anular la factura deja la cuenta en 0 y los abonos como saldo a favor (con creadoPor)", async () => {
      await fila("sp_cxc_registrar_pago", [C, cxcY.id, 600, MEDIO, null, hoy, hoy, USUARIO]);
      const r = await fila("sp_cxc_anular_por_factura", [C, cxcY.idFactura, USUARIO]);
      casi(r.saldoFavor, 600, "saldo a favor"); verdad(r.idSaldoFavor, "idSaldoFavor"); igual(r.idCuenta, cxcY.id, "cuenta");
      idSaldoAnulacion = r.idSaldoFavor;
      const cuenta = await cuentaCobrar(cxcY.id);
      igual(cuenta.estado, "ANULADA", "estado"); casi(cuenta.saldoPendiente, 0, "saldo pendiente");
      const s = await saldoFavor(idSaldoAnulacion);
      igual(s.origen, "ANULACION", "origen"); casi(s.monto, 600, "monto"); casi(s.saldoDisponible, 600, "disponible"); igual(s.estado, "DISPONIBLE", "estado"); igual(s.creadoPor, USUARIO, "creadoPor"); igual(s.idFacturaOrigen, cxcY.idFactura, "factura origen");
      const otra = await fila("sp_cxc_anular_por_factura", [C, cxcY.idFactura, USUARIO]);
      casi(otra.saldoFavor, 0, "segunda anulación no duplica"); igual(otra.idSaldoFavor, null, "sin saldo nuevo");
      const sinCuenta = await fila("sp_cxc_anular_por_factura", [C, nuevaFactura(), USUARIO]);
      igual(sinCuenta.idCuenta, null, "factura sin cuenta por cobrar"); casi(sinCuenta.saldoFavor, 0, "sin saldo a favor");
    });
    const cxcZ = await crearCuentaCobrar({ monto: 500 });
    await caso("CxC: aplicar saldo a favor a otra factura del mismo cliente", async () => {
      verdad(idSaldoAnulacion, "se necesita el saldo a favor del caso anterior");
      const r = await fila("sp_saldo_favor_aplicar", [C, idSaldoAnulacion, cxcZ.id, 200, hoy, USUARIO]);
      casi(r.saldoDisponible, 400, "disponible"); igual(r.estadoSaldo, "DISPONIBLE", "estado saldo"); casi(r.saldoPendiente, 300, "saldo de la cuenta"); igual(r.estadoCuenta, "PENDIENTE", "estado cuenta");
      igual(r.medioPago, MEDIO, "medio de pago del parámetro"); igual(r.referencia, `Saldo a favor #${idSaldoAnulacion}`, "referencia"); igual(r.registradoPor, USUARIO, "registradoPor"); casi(r.monto, 200, "monto");
      const pago = (await q("SELECT * FROM cxc_pagos WHERE id = ?", [r.idPago]))[0];
      casi(pago.monto, 200, "pago"); igual(pago.idCuentaCobrar, cxcZ.id, "cuenta del pago");
      const mov = (await q("SELECT * FROM saldos_favor_movimientos WHERE id = ?", [r.idMovimiento]))[0];
      igual(mov.tipo, "APLICACION", "tipo"); igual(mov.idPagoCxc, r.idPago, "pago enlazado"); igual(mov.idCuentaCobrar, cxcZ.id, "cuenta enlazada");
    });
    await caso("CxC: aplicar saldo a favor con errores (E400/E404/E503)", async () => {
      await esperarError("E400|El monto a aplicar debe ser mayor a cero.", () => llamar("sp_saldo_favor_aplicar", [C, idSaldoAnulacion, cxcZ.id, 0, hoy, USUARIO]));
      await esperarError("E400|El monto (₡1000) supera el saldo a favor disponible (₡400)", () => llamar("sp_saldo_favor_aplicar", [C, idSaldoAnulacion, cxcZ.id, 1000, hoy, USUARIO]));
      await esperarError("E404|Saldo a favor no encontrado.", () => llamar("sp_saldo_favor_aplicar", [C, 2147483000, cxcZ.id, 10, hoy, USUARIO]));
      await esperarError("E404|Cuenta por cobrar no encontrada.", () => llamar("sp_saldo_favor_aplicar", [C, idSaldoAnulacion, 2147483000, 10, hoy, USUARIO]));
      const anulada = await crearCuentaCobrar({ estado: "ANULADA", saldo: 0 });
      await esperarError("E400|Esta cuenta ya está anulada.", () => llamar("sp_saldo_favor_aplicar", [C, idSaldoAnulacion, anulada.id, 10, hoy, USUARIO]));
      await esperarError("E400|El abono admite como máximo 2 decimales.", () => llamar("sp_saldo_favor_aplicar", [C, idSaldoAnulacion, cxcZ.id, 10.555, hoy, USUARIO]));
      await q("UPDATE parametros_sistema SET valor = '' WHERE clave = 'cxc_medio_pago_saldo_favor'");
      await esperarError("E503|Falta configurar el parámetro del sistema", () => llamar("sp_saldo_favor_aplicar", [C, idSaldoAnulacion, cxcZ.id, 10, hoy, USUARIO]));
      await q("UPDATE parametros_sistema SET valor = 'ZZ' WHERE clave = 'cxc_medio_pago_saldo_favor'");
      await esperarError("E503|El parámetro «cxc_medio_pago_saldo_favor» (ZZ) no es un medio de pago", () => llamar("sp_saldo_favor_aplicar", [C, idSaldoAnulacion, cxcZ.id, 10, hoy, USUARIO]));
      await q("UPDATE parametros_sistema SET valor = ? WHERE clave = 'cxc_medio_pago_saldo_favor'", [MEDIO]);
    });
    await caso("CxC: el saldo a favor no se aplica a facturas de otro cliente", async () => {
      if (pacB === null) throw new Omitir("solo hay un paciente en la base");
      const deOtro = await crearCuentaCobrar({ paciente: pacB });
      await esperarError("E400|El saldo a favor solo se puede aplicar a facturas del mismo cliente.", () => llamar("sp_saldo_favor_aplicar", [C, idSaldoAnulacion, deOtro.id, 10, hoy, USUARIO]));
    });
    await caso("CxC: devolver saldo a favor (parcial, total, errores)", async () => {
      await esperarError("E400|El monto a devolver debe ser mayor a cero.", () => llamar("sp_saldo_favor_devolver", [C, idSaldoAnulacion, 0, MEDIO, null, hoy, hoy, USUARIO]));
      await esperarError("E400|Indique un medio de pago válido", () => llamar("sp_saldo_favor_devolver", [C, idSaldoAnulacion, 10, "ZZ", null, hoy, hoy, USUARIO]));
      await esperarError("E400|Fecha de la devolución: La fecha no puede ser futura.", () => llamar("sp_saldo_favor_devolver", [C, idSaldoAnulacion, 10, MEDIO, null, sumarDias(hoy, 1), hoy, USUARIO]));
      await esperarError("E400|La devolución (₡5000) no puede superar el saldo a favor disponible (₡400)", () => llamar("sp_saldo_favor_devolver", [C, idSaldoAnulacion, 5000, MEDIO, null, hoy, hoy, USUARIO]));
      await esperarError("E400|La devolución admite como máximo 2 decimales.", () => llamar("sp_saldo_favor_devolver", [C, idSaldoAnulacion, 10.123, MEDIO, null, hoy, hoy, USUARIO]));
      await esperarError("E404|Saldo a favor no encontrado.", () => llamar("sp_saldo_favor_devolver", [C, 2147483000, 10, MEDIO, null, hoy, hoy, USUARIO]));
      const parcial = await fila("sp_saldo_favor_devolver", [C, idSaldoAnulacion, 100, MEDIO, "transferencia", hoy, hoy, USUARIO]);
      casi(parcial.saldoDisponible, 300, "disponible"); igual(parcial.estadoSaldo, "DISPONIBLE", "estado"); igual(parcial.registradoPor, USUARIO, "registradoPor");
      const mov = (await q("SELECT * FROM saldos_favor_movimientos WHERE id = ?", [parcial.idMovimiento]))[0];
      igual(mov.tipo, "DEVOLUCION", "tipo"); casi(mov.monto, 100, "monto"); igual(mov.referencia, "transferencia", "referencia");
      const total = await fila("sp_saldo_favor_devolver", [C, idSaldoAnulacion, 300, MEDIO, null, hoy, hoy, USUARIO]);
      casi(total.saldoDisponible, 0, "disponible final"); igual(total.estadoSaldo, "AGOTADO", "estado final");
      await esperarError("E400|Este saldo a favor ya está agotado.", () => llamar("sp_saldo_favor_devolver", [C, idSaldoAnulacion, 1, MEDIO, null, hoy, hoy, USUARIO]));
      await esperarError("E400|Este saldo a favor ya está agotado.", () => llamar("sp_saldo_favor_aplicar", [C, idSaldoAnulacion, cxcZ.id, 1, hoy, USUARIO]));
    });

    // ======================= CxC: Notas de Crédito y Débito =======================
    await caso("CxC: Nota de Crédito parcial rebaja total y saldo, sin saldo a favor", async () => {
      const c = await crearCuentaCobrar();
      const r = await fila("sp_cxc_aplicar_credito_nota", [C, c.idFactura, pacA, nuevaNota(), 400, USUARIO]);
      casi(r.saldoAFavor, 0, "saldo a favor"); igual(r.idCuenta, c.id, "cuenta"); igual(r.idSaldoFavor, null, "sin saldo nuevo");
      const cuenta = await cuentaCobrar(c.id);
      casi(cuenta.saldoPendiente, 600, "saldo"); casi(cuenta.montoTotal, 600, "total"); igual(cuenta.estado, "PENDIENTE", "estado");
      // Nota de Débito sobre la misma cuenta
      const d = await fila("sp_cxc_aplicar_debito_nota", [C, c.idFactura, pacA, "ZZ-1", 30, hoy, 250, USUARIO]);
      igual(d.idCuenta, c.id, "cuenta del débito");
      const despues = await cuentaCobrar(c.id);
      casi(despues.saldoPendiente, 850, "saldo con débito"); casi(despues.montoTotal, 850, "total con débito");
    });
    await caso("CxC: Nota de Crédito mayor al saldo genera saldo a favor (con creadoPor) y se puede revertir", async () => {
      const c = await crearCuentaCobrar();
      const nota = nuevaNota();
      const r = await fila("sp_cxc_aplicar_credito_nota", [C, c.idFactura, pacA, nota, 1500, USUARIO]);
      casi(r.saldoAFavor, 500, "saldo a favor"); verdad(r.idSaldoFavor, "idSaldoFavor");
      const cuenta = await cuentaCobrar(c.id);
      casi(cuenta.saldoPendiente, 0, "saldo"); casi(cuenta.montoTotal, 0, "total"); igual(cuenta.estado, "PAGADA", "estado");
      const s = await saldoFavor(r.idSaldoFavor);
      igual(s.origen, "NOTA_CREDITO", "origen"); igual(s.idFacturaOrigen, nota, "nota de origen"); igual(s.creadoPor, USUARIO, "creadoPor"); igual(s.idCuentaCobrarOrigen, c.id, "cuenta de origen");
      const rev = await fila("sp_saldo_favor_revertir_nota", [C, nota, "sistema"]);
      igual(rev.resultado, "REVERTIDO", "resultado"); casi(rev.monto, 500, "monto");
      const revertido = await saldoFavor(r.idSaldoFavor);
      igual(revertido.estado, "REVERTIDO", "estado"); casi(revertido.saldoDisponible, 0, "disponible");
      igual((await fila("sp_saldo_favor_revertir_nota", [C, nota, "sistema"])).resultado, "SIN_SALDO", "segunda reversión");
      igual((await fila("sp_saldo_favor_revertir_nota", [C, nuevaNota(), "sistema"])).resultado, "SIN_SALDO", "nota sin saldo");
    });
    await caso("CxC: Nota de Crédito sobre cuenta pagada: todo es saldo a favor; si ya se usó, la reversión queda EN_USO", async () => {
      const pagada = await crearCuentaCobrar({ saldo: 0, estado: "PAGADA" });
      const nota = nuevaNota();
      const r = await fila("sp_cxc_aplicar_credito_nota", [C, pagada.idFactura, pacA, nota, 300, USUARIO]);
      casi(r.saldoAFavor, 300, "saldo a favor"); verdad(r.idSaldoFavor, "idSaldoFavor");
      const destino = await crearCuentaCobrar();
      await fila("sp_saldo_favor_aplicar", [C, r.idSaldoFavor, destino.id, 100, hoy, USUARIO]);
      const rev = await fila("sp_saldo_favor_revertir_nota", [C, nota, "sistema"]);
      igual(rev.resultado, "EN_USO", "resultado"); casi(rev.monto, 300, "monto");
      const s = await saldoFavor(r.idSaldoFavor);
      igual(s.estado, "DISPONIBLE", "no se revierte"); casi(s.saldoDisponible, 200, "disponible");
    });
    await caso("CxC: Nota de Crédito sobre cuenta inexistente o anulada no hace nada", async () => {
      const a = await fila("sp_cxc_aplicar_credito_nota", [C, nuevaFactura(), pacA, nuevaNota(), 100, USUARIO]);
      casi(a.saldoAFavor, 0, "sin cuenta"); igual(a.idCuenta, null, "sin cuenta");
      const anulada = await crearCuentaCobrar({ estado: "ANULADA", saldo: 0 });
      const b = await fila("sp_cxc_aplicar_credito_nota", [C, anulada.idFactura, pacA, nuevaNota(), 100, USUARIO]);
      casi(b.saldoAFavor, 0, "anulada");
    });
    await caso("CxC: Nota de Débito crea la cuenta si no existía y reabre una cuenta pagada", async () => {
      const idFactura = nuevaFactura();
      const d = await fila("sp_cxc_aplicar_debito_nota", [C, idFactura, pacA, "ZZ-ND", 30, hoy, 250, USUARIO]);
      verdad(d.idCuenta, "cuenta creada");
      const c = (await q("SELECT *, DATE_FORMAT(fechaEmision, '%Y-%m-%d') AS emision, DATE_FORMAT(fechaVencimiento, '%Y-%m-%d') AS vence FROM cuentas_cobrar WHERE id = ?", [d.idCuenta]))[0];
      casi(c.montoTotal, 250, "total"); casi(c.saldoPendiente, 250, "saldo"); igual(c.estado, "PENDIENTE", "estado"); igual(c.plazoDias, 30, "plazo"); igual(c.emision, hoy, "emisión"); igual(c.vence, sumarDias(hoy, 30), "vencimiento");
      const pagada = await crearCuentaCobrar({ saldo: 0, estado: "PAGADA" });
      await fila("sp_cxc_aplicar_debito_nota", [C, pagada.idFactura, pacA, "ZZ-ND2", 30, hoy, 100, USUARIO]);
      const reabierta = await cuentaCobrar(pagada.id);
      igual(reabierta.estado, "PENDIENTE", "reabierta"); casi(reabierta.saldoPendiente, 100, "saldo reabierto"); casi(reabierta.montoTotal, 1100, "total");
    });

    // ======================= triggers: anti-borrado y auditoría =======================
    await caso("Triggers: no se puede borrar físicamente un registro financiero (E403)", async () => {
      await esperarError("E403|No se permite borrar registros financieros", () => q("DELETE FROM cxp_pagos WHERE id = ?", [pagoParcial]));
      await esperarError("E403|No se permite borrar registros financieros", () => q("DELETE FROM cuentas_cobrar WHERE id = ?", [cxcX.id]));
      await esperarError("E403|No se permite borrar registros financieros", () => q("DELETE FROM saldos_favor_clientes WHERE id = ?", [idSaldoAnulacion]));
      await esperarError("E403|No se permite borrar registros financieros", () => q("DELETE FROM cuentas_pagar WHERE id = ?", [cuentaA]));
    });
    await caso("Triggers: el borrado de mantenimiento con motivo se permite y queda en auditoria_financiera", async () => {
      await q("SET @mantenimiento_motivo = 'prueba de integración'");
      try {
        await q("DELETE FROM cxp_pagos WHERE id = ?", [pagoParcial]);
      } finally {
        await q("SET @mantenimiento_motivo = NULL");
      }
      igual((await q("SELECT COUNT(*) AS n FROM cxp_pagos WHERE id = ?", [pagoParcial]))[0].n, 0, "el registro se borró");
      const aud = (await q("SELECT * FROM auditoria_financiera WHERE tabla = 'cxp_pagos' AND accion = 'DELETE' AND idRegistro = ?", [String(pagoParcial)]))[0];
      verdad(aud, "fila DELETE en la auditoría"); igual(aud.motivo, "prueba de integración", "motivo"); verdad(aud.datosAntes, "datosAntes");
    });
    await caso("Triggers: los INSERT y UPDATE de las operaciones quedan en la auditoría con el usuario", async () => {
      const ins = (await q("SELECT * FROM auditoria_financiera WHERE tabla = 'cxp_pagos' AND accion = 'INSERT' AND idRegistro = ?", [String(pagoTotal)]))[0];
      verdad(ins, "INSERT de cxp_pagos"); igual(ins.usuario, USUARIO, "usuario del INSERT"); verdad(ins.datosDespues, "datosDespues");
      const ups = await q("SELECT * FROM auditoria_financiera WHERE tabla = 'cuentas_pagar' AND accion = 'UPDATE' AND idRegistro = ?", [String(cuentaA)]);
      verdad(ups.length >= 3, `UPDATE de cuentas_pagar auditados (hubo ${ups.length}, se esperaban al menos 3)`);
      verdad(ups.every(u => u.usuario === USUARIO), "todos los UPDATE con el usuario");
      const insCuenta = await q("SELECT id FROM auditoria_financiera WHERE tabla = 'cuentas_pagar' AND accion = 'INSERT' AND idRegistro = ?", [String(cuentaA)]);
      igual(insCuenta.length, 1, "INSERT de cuentas_pagar");
      const insSaldo = await q("SELECT id FROM auditoria_financiera WHERE tabla = 'saldos_favor_clientes' AND accion = 'INSERT' AND idRegistro = ?", [String(idSaldoAnulacion)]);
      igual(insSaldo.length, 1, "INSERT de saldos_favor_clientes");
    });

    // ======================= rollback =======================
    await conn.rollback();
    const quedo = (await q("SELECT COUNT(*) AS n FROM cuentas_pagar WHERE id = ?", [cuentaA]))[0].n;
    await caso("ROLLBACK: no queda nada de la prueba", async () => igual(quedo, 0, "cuentas de prueba que persisten"));
  } catch (err) {
    console.error(`\nERROR inesperado: ${err.message}`);
    fallaron++;
  } finally {
    await conn.rollback().catch(() => {});
    await conn.end();
  }

  console.log(`\nResumen: ${pasaron} PASS, ${fallaron} FAIL, ${omitidos} SKIP.`);
  if (fallaron > 0) process.exitCode = 1;
}

main().catch(err => {
  console.error(`ERROR: ${err.message}`);
  process.exitCode = 1;
});
