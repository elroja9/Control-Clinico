// Instala (o actualiza) los procedimientos almacenados y los triggers de auditoría de la base de datos.
//
//   npm run db:procedimientos                      instala todo (idempotente: se puede correr las veces que haga falta)
//   npm run db:procedimientos -- --solo-verificar  solo informa qué está instalado frente a lo esperado
//
// Qué hace, en orden:
//   1. Se conecta con las variables del .env (DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME).
//   2. Verifica que existan auditoria_financiera y esquema_procedimientos (migración
//      docs/sql/2026-12-03-auditoria-financiera.sql); si faltan, se detiene y lo explica.
//   3. Ejecuta cada db/procedimientos/*.sql (en orden) dividido por las líneas "-- @@" (no usa DELIMITER).
//   4. Genera e instala los triggers de auditoría / anti-borrado leyendo las columnas reales de
//      information_schema (así siguen los cambios de esquema: basta volver a correr el instalador).
//   5. Registra la versión (db/procedimientos/version.json) en esquema_procedimientos.
// Termina con código distinto de 0 si algo falla.

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";
import dotenv from "dotenv";

dotenv.config();

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR_PROCEDIMIENTOS = path.join(RAIZ, "db", "procedimientos");
const SEPARADOR = "-- @@";
const MIGRACION = "docs/sql/2026-12-03-auditoria-financiera.sql";

// Tablas financieras con auditoría y bloqueo de borrado físico.
const TABLAS_AUDITADAS = [
  "cuentas_pagar", "cxp_pagos", "cxp_notas_credito",
  "cuentas_cobrar", "cxc_pagos",
  "saldos_favor_clientes", "saldos_favor_movimientos",
  "cierres_fiscales", "facturas",
  // Programa de fidelidad (migración docs/sql/2026-12-11-fidelidad.sql): libro de sellos y tarjetas.
  "fidelidad_movimientos", "fidelidad_tarjetas",
  // Historial de cambios de las citas (migración docs/sql/2026-12-11-reservas-autogestion.sql): es una bitácora, no se borra.
  "citas_historial"
];
const TABLAS_DE_CONTROL = ["auditoria_financiera", "esquema_procedimientos"];

// Solo columnas escalares entran al JSON de la auditoría: se omiten LONGTEXT/MEDIUMTEXT/TEXT/BLOB/JSON
// (xml_firmado, respuesta_hacienda, datos de cierres...), que serían enormes en cada fila de la bitácora.
const TIPOS_ESCALARES = new Set([
  "tinyint", "smallint", "mediumint", "int", "integer", "bigint", "decimal", "numeric", "float", "double",
  "char", "varchar", "tinytext", "date", "datetime", "timestamp", "time", "year", "enum", "set"
]);

const soloVerificar = process.argv.slice(2).includes("--solo-verificar");

const ident = nombre => "`" + String(nombre).replace(/`/g, "``") + "`";
const literal = texto => "'" + String(texto).replace(/\\/g, "\\\\").replace(/'/g, "''") + "'";

function fallar(mensaje) {
  console.error(`\nERROR: ${mensaje}`);
  process.exitCode = 1;
}

/** Divide un archivo .sql en sentencias por las líneas que contienen solo "-- @@". */
function dividirSentencias(texto) {
  const partes = [];
  let actual = [];
  for (const linea of texto.split(/\r?\n/)) {
    if (linea.trim() === SEPARADOR) {
      partes.push(actual.join("\n"));
      actual = [];
    } else {
      actual.push(linea);
    }
  }
  partes.push(actual.join("\n"));
  // Se descartan los bloques vacíos o que solo traen comentarios.
  return partes
    .map(p => p.trim())
    .filter(p => p.split("\n").some(l => l.trim() !== "" && !l.trim().startsWith("--")));
}

/** Nombre y tipo del objeto que crea una sentencia CREATE PROCEDURE/FUNCTION (null si no es un CREATE). */
function objetoCreado(sentencia) {
  const m = /CREATE\s+(PROCEDURE|FUNCTION)\s+`?(\w+)`?/i.exec(sentencia);
  return m ? { tipo: m[1].toUpperCase(), nombre: m[2] } : null;
}

const nombresTriggers = tabla => ["ai", "au", "bd"].map(s => `trg_aud_${tabla}_${s}`);

/** Genera los 3 triggers (AFTER INSERT, AFTER UPDATE, BEFORE DELETE) de una tabla a partir de sus columnas. */
function generarTriggers(tabla, columnas) {
  const auditadas = columnas.filter(c => TIPOS_ESCALARES.has(String(c.tipo).toLowerCase()));
  if (auditadas.length === 0) throw new Error(`La tabla ${tabla} no tiene columnas escalares que auditar.`);
  const pk = columnas.find(c => c.clave === "PRI");
  const json = fila => `JSON_OBJECT(${auditadas.map(c => `${literal(c.nombre)}, ${fila}.${ident(c.nombre)}`).join(", ")})`;
  const idDe = fila => (pk ? `CAST(${fila}.${ident(pk.nombre)} AS CHAR)` : "NULL");
  const [ai, au, bd] = nombresTriggers(tabla);
  const t = ident(tabla);
  const sinCambios = auditadas.map(c => `OLD.${ident(c.nombre)} <=> NEW.${ident(c.nombre)}`).join(" AND ");

  return [
    {
      nombre: ai,
      sql: `CREATE TRIGGER ${ident(ai)} AFTER INSERT ON ${t} FOR EACH ROW
INSERT INTO auditoria_financiera (tabla, idRegistro, accion, datosAntes, datosDespues, usuario, motivo)
VALUES (${literal(tabla)}, ${idDe("NEW")}, 'INSERT', NULL, ${json("NEW")}, LEFT(@usuario_app, 100), NULL)`
    },
    {
      nombre: au,
      sql: `CREATE TRIGGER ${ident(au)} AFTER UPDATE ON ${t} FOR EACH ROW
BEGIN
  IF NOT (${sinCambios}) THEN
    INSERT INTO auditoria_financiera (tabla, idRegistro, accion, datosAntes, datosDespues, usuario, motivo)
    VALUES (${literal(tabla)}, ${idDe("NEW")}, 'UPDATE', ${json("OLD")}, ${json("NEW")}, LEFT(@usuario_app, 100), NULL);
  END IF;
END`
    },
    {
      nombre: bd,
      sql: `CREATE TRIGGER ${ident(bd)} BEFORE DELETE ON ${t} FOR EACH ROW
BEGIN
  IF @mantenimiento_motivo IS NULL OR @mantenimiento_motivo = '' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'E403|No se permite borrar registros financieros: anúlelos.';
  END IF;
  INSERT INTO auditoria_financiera (tabla, idRegistro, accion, datosAntes, datosDespues, usuario, motivo)
  VALUES (${literal(tabla)}, ${idDe("OLD")}, 'DELETE', ${json("OLD")}, NULL, LEFT(@usuario_app, 100), LEFT(@mantenimiento_motivo, 255));
END`
    }
  ];
}

async function tablasExistentes(conexion, nombres) {
  const [filas] = await conexion.query(
    "SELECT TABLE_NAME AS nombre FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (?)",
    [nombres]
  );
  return new Set(filas.map(f => f.nombre));
}

async function columnasDe(conexion, tabla) {
  const [filas] = await conexion.query(
    "SELECT COLUMN_NAME AS nombre, DATA_TYPE AS tipo, COLUMN_KEY AS clave FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION",
    [tabla]
  );
  return filas;
}

function pista(err) {
  if (err?.errno === 1419) {
    return "\n  Pista: MySQL tiene el binlog activo y el usuario no es SUPER. Ejecute una vez como administrador: SET GLOBAL log_bin_trust_function_creators = 1; (o use un usuario con privilegios SUPER / SET_USER_ID).";
  }
  if (err?.errno === 1044 || err?.errno === 1142) {
    return "\n  Pista: al usuario de la aplicación le faltan privilegios (CREATE ROUTINE, ALTER ROUTINE, TRIGGER).";
  }
  return "";
}

async function main() {
  const { DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME } = process.env;
  if (!DB_HOST || !DB_USER || !DB_NAME) return fallar("Faltan DB_HOST, DB_USER o DB_NAME en el archivo .env.");

  let version;
  try {
    version = JSON.parse(await fs.readFile(path.join(DIR_PROCEDIMIENTOS, "version.json"), "utf8")).version;
    if (!version || typeof version !== "string") throw new Error("sin campo version");
  } catch (err) {
    return fallar(`No se pudo leer db/procedimientos/version.json (${err.message}).`);
  }

  const archivos = (await fs.readdir(DIR_PROCEDIMIENTOS)).filter(f => f.toLowerCase().endsWith(".sql")).sort();
  const porArchivo = [];
  for (const archivo of archivos) {
    const texto = await fs.readFile(path.join(DIR_PROCEDIMIENTOS, archivo), "utf8");
    porArchivo.push({ archivo, sentencias: dividirSentencias(texto) });
  }
  const esperados = porArchivo.flatMap(a => a.sentencias.map(objetoCreado).filter(Boolean));

  const conexion = await mysql.createConnection({
    host: DB_HOST,
    port: Number(DB_PORT) || 3306,
    user: DB_USER,
    password: DB_PASSWORD || "",
    database: DB_NAME,
    charset: "utf8mb4",
    connectTimeout: 10000
  });

  try {
    console.log(`Base de datos: ${DB_NAME} en ${DB_HOST}. Versión esperada de los procedimientos: ${version}.`);

    const control = await tablasExistentes(conexion, TABLAS_DE_CONTROL);
    const sinControl = TABLAS_DE_CONTROL.filter(t => !control.has(t));
    if (sinControl.length > 0) {
      return fallar(`Faltan las tablas ${sinControl.join(", ")}. Ejecute primero la migración ${MIGRACION} en la consola de MySQL y vuelva a correr este comando.`);
    }
    const existentes = await tablasExistentes(conexion, TABLAS_AUDITADAS);
    const sinTabla = TABLAS_AUDITADAS.filter(t => !existentes.has(t));
    if (sinTabla.length > 0) {
      return fallar(`Faltan las tablas auditadas ${sinTabla.join(", ")} (financieras, de fidelidad o el historial de citas). Aplique las migraciones pendientes de docs/sql (p. ej. 2026-12-11-fidelidad.sql y 2026-12-11-reservas-autogestion.sql) y vuelva a correr este comando.`);
    }

    if (soloVerificar) return await verificar(conexion, version, esperados);
    await instalar(conexion, version, porArchivo);
  } finally {
    await conexion.end();
  }
}

async function verificar(conexion, version, esperados) {
  const [rutinas] = await conexion.query("SELECT ROUTINE_NAME AS nombre FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = DATABASE()");
  const [triggers] = await conexion.query("SELECT TRIGGER_NAME AS nombre FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE() AND TRIGGER_NAME LIKE 'trg\\_aud\\_%'");
  const [filaVersion] = await conexion.query("SELECT version FROM esquema_procedimientos WHERE id = 1");
  const instaladas = new Set(rutinas.map(r => r.nombre.toLowerCase()));
  const triggersInstalados = new Set(triggers.map(t => t.nombre));

  const faltanRutinas = esperados.filter(o => !instaladas.has(o.nombre.toLowerCase()));
  const triggersEsperados = TABLAS_AUDITADAS.flatMap(nombresTriggers);
  const faltanTriggers = triggersEsperados.filter(t => !triggersInstalados.has(t));
  const versionInstalada = filaVersion[0]?.version ?? null;

  console.log(`\nVersión instalada: ${versionInstalada ?? "(ninguna)"}  | esperada: ${version}  -> ${versionInstalada === version ? "OK" : "DIFERENTE"}`);
  console.log(`Procedimientos/funciones: ${esperados.length - faltanRutinas.length} de ${esperados.length} instalados.`);
  for (const o of faltanRutinas) console.log(`  FALTA ${o.tipo.toLowerCase()} ${o.nombre}`);
  console.log(`Triggers de auditoría: ${triggersEsperados.length - faltanTriggers.length} de ${triggersEsperados.length} instalados.`);
  for (const t of faltanTriggers) console.log(`  FALTA trigger ${t}`);

  if (versionInstalada !== version || faltanRutinas.length > 0 || faltanTriggers.length > 0) {
    process.exitCode = 1;
    console.log("\nLa instalación está incompleta o desactualizada: ejecute npm run db:procedimientos.");
  } else {
    console.log("\nTodo instalado y al día.");
  }
}

async function instalar(conexion, version, porArchivo) {
  let fallos = 0;
  let rutinas = 0;

  for (const { archivo, sentencias } of porArchivo) {
    let ok = 0;
    for (const sentencia of sentencias) {
      try {
        await conexion.query(sentencia);
        ok++;
        if (objetoCreado(sentencia)) rutinas++;
      } catch (err) {
        fallos++;
        const primera = sentencia.split("\n").find(l => l.trim() && !l.trim().startsWith("--")) ?? sentencia;
        console.error(`  FALLÓ en ${archivo}: ${primera.trim()}\n    ${err.code ?? ""} ${err.message}${pista(err)}`);
      }
    }
    console.log(`${archivo}: ${ok} de ${sentencias.length} sentencias ejecutadas.`);
  }

  let triggers = 0;
  for (const tabla of TABLAS_AUDITADAS) {
    try {
      const columnas = await columnasDe(conexion, tabla);
      for (const trigger of generarTriggers(tabla, columnas)) {
        await conexion.query(`DROP TRIGGER IF EXISTS ${ident(trigger.nombre)}`);
        await conexion.query(trigger.sql);
        triggers++;
      }
      console.log(`Triggers de ${tabla}: instalados.`);
    } catch (err) {
      fallos++;
      console.error(`  FALLÓ la auditoría de ${tabla}: ${err.code ?? ""} ${err.message}${pista(err)}`);
    }
  }

  if (fallos > 0) {
    return fallar(`${fallos} sentencia(s) fallaron: NO se registró la versión ${version}. Corrija el problema y vuelva a ejecutar.`);
  }
  await conexion.query("REPLACE INTO esquema_procedimientos (id, version, instaladoEn) VALUES (1, ?, NOW())", [version]);
  console.log(`\nListo: ${rutinas} procedimientos/funciones y ${triggers} triggers instalados. Versión registrada: ${version}.`);
  console.log("Reinicie la aplicación (npm run pm2:restart) para que tome la versión nueva.");
}

main().catch(err => {
  fallar(`${err.code ?? ""} ${err.message}${pista(err)}`);
});
