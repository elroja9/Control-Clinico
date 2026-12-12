# Procedimientos almacenados financieros

Las operaciones financieras críticas con base de datos (pagos, anulaciones, saldo a favor, notas de
crédito) viven en procedimientos almacenados de MySQL. Node solo los llama con `CALL`. El modo sin base
de datos (arreglos en memoria) conserva su lógica en JavaScript.

## Qué se instala

| Objeto | Para qué |
| --- | --- |
| `sp_cxp_registrar_pago`, `sp_cxp_anular_pago`, `sp_cxp_anular` | Pagos a proveedores y anulación de cuentas por pagar (incluye devolución de inventario y volver el correo a Pendiente). |
| `sp_cxp_aplicar_nota_credito` | Nota de crédito del proveedor sobre una cuenta por pagar. |
| `sp_cxp_clasificar_bien` | Clasificación como bien de capital (D-101). |
| `sp_cxc_registrar_pago`, `sp_cxc_anular_por_factura` | Abonos de clientes y parte de cuentas por cobrar al anular una factura. |
| `sp_cxc_aplicar_credito_nota`, `sp_cxc_aplicar_debito_nota` | Efecto de las Notas de Crédito/Débito en la cuenta por cobrar. |
| `sp_saldo_favor_aplicar`, `sp_saldo_favor_devolver`, `sp_saldo_favor_revertir_nota`, `sp_saldo_favor_crear` | Saldo a favor de los clientes. |
| `fn_periodo_fiscal_cerrado` y auxiliares (`sp_error`, `sp_periodo_exigir`, `sp_validar_*`, `sp_normalizar_monto_abono`, `fn_fmt_monto`, `fn_iso_ahora`) | Validaciones compartidas. |
| Triggers `trg_aud_<tabla>_ai / _au / _bd` | Auditoría y bloqueo del borrado físico en `cuentas_pagar`, `cxp_pagos`, `cxp_notas_credito`, `cuentas_cobrar`, `cxc_pagos`, `saldos_favor_clientes`, `saldos_favor_movimientos`, `cierres_fiscales`, `facturas`, `fidelidad_tarjetas` y `fidelidad_movimientos` (programa de fidelidad, migración `2026-12-11-fidelidad.sql`) y `citas_historial` (bitácora de cambios de las citas, migración `2026-12-11-reservas-autogestion.sql`). |

Los procedimientos nunca abren ni cierran transacciones: la transacción es de Node
(`getConnection` → `beginTransaction` → `SET @usuario_app` → `CALL` → `commit`/`rollback`). Los errores se
señalan con `SIGNAL` y un mensaje `CODIGO|texto` (`E400`, `E403`, `E404`, `E409`, `E409P` = período fiscal
cerrado que requiere confirmación, `E503` = parámetro o catálogo faltante); `server/procedimientos.ts` los
traduce a la respuesta HTTP.

El código vive en `db/procedimientos/*.sql` (separador de sentencias: una línea con solo `-- @@`) y la
versión en `db/procedimientos/version.json`. Los triggers los genera el instalador leyendo las columnas
reales de `information_schema`, así que siguen los cambios de esquema.

## Instalar o actualizar en la VM

1. Migraciones pendientes de `docs/sql` (incluida `2026-12-03-auditoria-financiera.sql`, que crea
   `auditoria_financiera` y `esquema_procedimientos`), en la consola de MySQL. El instalador exige que existan
   todas las tablas auditadas (incluidas las de fidelidad y `citas_historial`): aplique antes
   `2026-12-11-fidelidad` y `2026-12-11-reservas-autogestion`, o se detiene con un mensaje que las nombra.
2. `git pull`
3. `npm install`
4. `npm run db:procedimientos` (idempotente: se puede repetir; con `-- --solo-verificar` solo informa).
5. `npm run pm2:restart`

Si MySQL tiene el binlog activo y el usuario no es SUPER, el instalador avisa: ejecute una vez como
administrador `SET GLOBAL log_bin_trust_function_creators = 1;`.

Cada vez que cambie algo en `db/procedimientos` hay que subir el número de `version.json`. Al arrancar, el
servidor compara esa versión con la de `esquema_procedimientos`; `GET /api/db-status` la expone en
`procedimientos: { esperada, instalada, ok }`. Si no coinciden, las rutas que usan procedimientos responden
503 «Faltan los procedimientos almacenados de la base de datos (versión X). Ejecute npm run db:procedimientos.».

Para probar contra la base real (todo dentro de una transacción que se deshace): `npm run db:probar-procedimientos`.

## Borrado de mantenimiento

Los registros financieros no se borran: se anulan. Si hay que borrar uno de verdad (dato de prueba, error de
carga), se declara el motivo en la misma sesión; queda en la auditoría:

```sql
SET @mantenimiento_motivo = 'Cuenta duplicada cargada por error, autorizado por el contador';
DELETE FROM cxp_pagos WHERE id = 123;
SET @mantenimiento_motivo = NULL;
```

Sin `@mantenimiento_motivo` el `DELETE` falla con `E403|No se permite borrar registros financieros: anúlelos.`

## Consultar la auditoría

`auditoria_financiera` guarda `tabla`, `idRegistro`, `accion` (`INSERT`, `UPDATE`, `DELETE`), `datosAntes`,
`datosDespues` (JSON con las columnas escalares; se omiten textos largos como el XML firmado), `usuario`
(quien hizo la operación, tomado de `@usuario_app`; `sistema` para efectos automáticos), `motivo` y `creadoEn`.

```sql
-- Historia de una cuenta por pagar
SELECT creadoEn, accion, usuario, datosAntes, datosDespues
  FROM auditoria_financiera WHERE tabla = 'cuentas_pagar' AND idRegistro = '123' ORDER BY id;

-- Borrados de mantenimiento
SELECT creadoEn, tabla, idRegistro, usuario, motivo, datosAntes
  FROM auditoria_financiera WHERE accion = 'DELETE' ORDER BY id DESC;

-- Cambios del saldo de una cuenta
SELECT creadoEn, usuario,
       JSON_EXTRACT(datosAntes, '$.saldoPendiente') AS antes, JSON_EXTRACT(datosDespues, '$.saldoPendiente') AS despues
  FROM auditoria_financiera WHERE tabla = 'cuentas_cobrar' AND accion = 'UPDATE' AND idRegistro = '45' ORDER BY id;
```
