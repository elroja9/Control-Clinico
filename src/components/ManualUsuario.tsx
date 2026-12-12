import { useEffect, useState, type CSSProperties } from 'react';
import { ArrowLeft, Printer } from 'lucide-react';
import { Button } from './ui/Button';

interface Bloque {
  sub: string;
  pasos: string[];
  img?: string;
}

interface Seccion {
  id: string;
  titulo: string;
  intro: string;
  bloques: Bloque[];
  nota?: string;
}

// Capturas en public/manual/<carpeta>/, tomadas con datos ficticios para cada perfil de empresa
const CARPETAS: Record<string, string> = { Fisioterapia: 'fisioterapia', 'Nutrición': 'nutricion', Ambas: 'ambas', Spa: 'spa', Legal: 'legal' };

// El contenido se arma según el perfil: un despacho legal no ve consultas ni reportería, y una clínica no ve casos.
const secciones = (perfil: string): Seccion[] => {
  const esLegal = perfil === 'Legal';
  const f = (n: string) => `/manual/${CARPETAS[perfil] ?? 'ambas'}/${n}.jpg`;
  const veFisio = perfil === 'Fisioterapia' || perfil === 'Ambas';
  // Spa y Ambas abren el formulario de nutrición por defecto
  const veNutri = !veFisio || perfil === 'Ambas';
  const pac = esLegal ? 'cliente' : 'paciente';
  const pacs = esLegal ? 'clientes' : 'pacientes';
  const empresa = esLegal ? 'Despacho' : 'Clínica';
  const lista: (Seccion | false)[] = [
    {
      id: 'inicio',
      titulo: 'Primeros pasos',
      intro: 'Cómo ingresar al sistema y moverse entre sus secciones.',
      bloques: [
        {
          sub: 'Iniciar sesión',
          img: '/manual/login.jpg',
          pasos: [
            'Escriba su usuario o correo y su contraseña, y pulse "Iniciar sesión".',
            'Si olvidó la contraseña, pulse "¿Olvidó su contraseña?", indique su usuario o correo y recibirá una contraseña temporal; al ingresar con ella se le pedirá crear una contraseña propia. Si solicita varias, use siempre la del correo más reciente.',
            'Si su usuario está bloqueado, el sistema se lo indicará: pulse "Solicitar desbloqueo" y un administrador lo desbloqueará. Un usuario bloqueado no recibe contraseña temporal. El administrador de TuanisBooking bloquea, desbloquea y restablece contraseñas desde "Gestionar usuarios" en Administración SaaS.',
            'Para registrar una empresa nueva, use "Registrar empresa", complete los datos de la empresa y del usuario administrador. La cuenta queda pendiente hasta que el equipo de TuanisBooking la active.'
          ]
        },
        {
          sub: 'Navegación',
          pasos: [
            'El menú de la izquierda agrupa las secciones en Clínica / Despacho, Finanzas y Configuración. En el celular se abre con el botón de menú de la barra superior.',
            'Los números junto a cada sección indican registros, citas sin confirmar o cuentas pendientes.',
            'Cada sección tiene su propia dirección: puede guardarla en favoritos, refrescar la página sin perder la sección y usar el botón "Atrás" del navegador.',
            'Si sale de una sección con un formulario a medio llenar, el sistema le pedirá confirmación para no perder lo digitado.',
            'Para terminar, pulse "Salir" en la barra superior.'
          ]
        }
      ]
    },
    {
      id: 'configuracion',
      titulo: `Configuración inicial (Personalizar ${empresa})`,
      intro: 'Antes de atender y facturar, complete estos apartados en este orden. Solo el Administrador debe modificarlos.',
      bloques: [
        {
          sub: 'Identidad de marca y datos fiscales',
          img: f('branding'),
          pasos: [
            'Pulse "Editar Marca" para cambiar nombre comercial, razón social, cédula física o jurídica, dirección (provincia, cantón, distrito y otras señas), colores y logo.',
            'Indique el código de actividad económica de Hacienda y el correo emisor de facturas.'
          ]
        },
        {
          sub: 'Horario de atención',
          pasos: [
            'Marque los días y horas en que se atiende y pulse "Guardar Horario". La agenda y las reservas en línea solo ofrecen espacios dentro de este horario.'
          ]
        },
        {
          sub: 'Servicios y tarifas',
          pasos: [
            'Pulse "Nuevo Servicio o Artículo". Un servicio es una sesión o cita (con duración); un artículo es un producto con existencias.',
            'El código CABYS (13 dígitos) es obligatorio para poder facturar.',
            'Puede usar "Cargar Servicios por Defecto" para empezar con un catálogo sugerido según su perfil y luego ajustar precios.',
            'En los artículos, "Ajustar Stock" corrige las existencias.'
          ]
        },
        {
          sub: 'Firma digital de Hacienda (facturación electrónica)',
          pasos: [
            'Suba el certificado criptográfico (.p12), escriba el PIN del certificado y el usuario y contraseña de ATV.',
            'Elija el ambiente: "Pruebas Locales" (no envía nada a Hacienda), "Sandbox" (pruebas de Hacienda) o "Producción" (facturas reales).',
            'Pulse "Probar Configuración" y luego "Guardar Configuración Hacienda". El sistema avisa si el certificado está vencido.'
          ]
        },
        {
          sub: 'Parámetros contables',
          pasos: [
            'En "Editar Marca", bloque "Parámetros contables", defina el plazo de crédito a clientes y el plazo de pago a proveedores, en días.',
            'El plazo de clientes se sugiere al facturar a crédito (se puede cambiar en cada factura) y define el vencimiento de la cuenta por cobrar.',
            'El plazo de proveedores se sugiere al registrar una compra y se usa cuando el XML del proveedor no trae plazo.'
          ]
        },
        {
          sub: 'Correo de salida (SMTP)',
          pasos: [
            'Elija el proveedor (Google o Microsoft), escriba el correo remitente y la contraseña de aplicación, y pulse "Guardar Configuración SMTP".',
            'Active las notificaciones de agenda y el recordatorio automático si desea que se envíen confirmaciones y recordatorios de citas.'
          ]
        },
        {
          sub: 'Correo entrante (facturas de proveedores)',
          pasos: [
            'Configure el buzón al que sus proveedores envían las facturas electrónicas y pulse "Guardar correo entrante".',
            'El sistema revisa ese buzón cada 5 minutos, en solo lectura (no marca, mueve ni borra correos), y deja las facturas en la pantalla "Recibidas" de Cuentas por Pagar.'
          ]
        },
        {
          sub: 'Usuarios y colaboradores',
          pasos: [
            'Pulse "Nuevo Colaborador", indique nombre, usuario, correo, contraseña y rol (Administrador, Profesional o Contador), y pulse "Guardar Colaborador".',
            'Contador: acceso de solo lectura a facturación, cuentas por pagar y reportes fiscales; sin acceso a expedientes ni citas.',
            'Un colaborador inactivo ya no puede ingresar. La cantidad de usuarios depende de su plan.'
          ]
        },
        {
          sub: 'Reservas en línea y fidelidad',
          pasos: [
            'En "Reservas en línea" defina qué citas se reservan desde la página pública, los tiempos de la agenda y si el ' + pac + ' puede cancelar o reprogramar. Se explica en la sección Reservas en línea.',
            'En "Fidelidad" (solo el Administrador la modifica) active el programa y cree las tarjetas de sellos. Se explica en la sección Tarjeta de fidelidad.'
          ]
        },
        ...(esLegal ? [] : [{
          sub: 'Nutrición: porcentajes y plantillas de dieta',
          pasos: [
            'Defina los porcentajes de déficit o superávit calórico que usa en sus prescripciones.',
            'Cree plantillas de dieta para reutilizarlas en el menú semanal de las consultas.'
          ]
        }])
      ]
    },
    {
      id: 'resumen',
      titulo: 'Resumen',
      intro: `Pantalla de inicio con los indicadores del día: citas de hoy, ${pacs}${esLegal ? ', casos abiertos y documentos pendientes o vencidos' : ' y consultas por especialidad'}.`,
      bloques: [
        { sub: 'Uso', img: f('dashboard'), pasos: ['Pulse cualquier indicador para ir directo a la sección correspondiente.'] }
      ]
    },
    {
      id: 'pacientes',
      titulo: esLegal ? 'Clientes' : 'Pacientes / Expedientes',
      intro: `Registro de los datos personales de cada ${pac}.`,
      bloques: [
        {
          sub: `Registrar un ${pac}`,
          img: f('paciente-form'),
          pasos: [
            `Pulse "${esLegal ? 'Registrar cliente' : 'Registrar expediente'}".`,
            'Complete los campos obligatorios (marcados con *): nombre completo y número de identificación. El tipo de cédula (física, jurídica o extranjero) se usa al facturar.',
            ...(esLegal ? [] : ['Agregue antecedentes como fracturas, cirugías, alergias o padecimientos; aparecen como resumen en la ficha.']),
            `Pulse "${esLegal ? 'Guardar cliente' : 'Guardar expediente'}".`
          ]
        },
        {
          sub: 'Buscar y administrar',
          img: f('patients'),
          pasos: [
            'Use el buscador por nombre o cédula.',
            'El lápiz edita los datos personales y la papelera elimina el registro (pide confirmación).',
            ...(esLegal
              ? ['"Ver casos" muestra los casos de ese cliente.']
              : ['"Nueva consulta" abre el formulario de atención; "Editar última" abre la consulta más reciente.'])
          ]
        }
      ]
    },
    {
      id: 'agenda',
      titulo: 'Agenda y calendario',
      intro: 'Programación de citas por profesional, con avisos por correo.',
      bloques: [
        {
          sub: 'Ver la agenda',
          img: f('agenda-semana'),
          pasos: [
            'Cambie entre las vistas Mes, Semana y Día, y avance o retroceda con las flechas.',
            'Filtre por profesional o vea "Todos los especialistas".',
            'El "Resumen del Día" lista las citas de la fecha seleccionada.'
          ]
        },
        {
          sub: 'Crear o editar una cita',
          img: f('cita-form'),
          pasos: [
            `Pulse "Nueva cita" o un espacio "Disponible". Busque al ${pac} por nombre o cédula.`,
            'Elija servicio, profesional, fecha, hora y duración, y el estado de la cita.',
            `Las notas internas de agenda no se envían al ${pac}.`,
            'Puede marcar la cita como visita a domicilio; el sistema usa la dirección del profesional (Mi Perfil) para estimar el traslado.',
            'Pulse "Crear cita". Si el correo está configurado, se envía la notificación automáticamente.'
          ]
        },
        {
          sub: 'Acciones sobre una cita',
          pasos: [
            ...(esLegal ? [] : ['"Iniciar consulta" abre el formulario clínico con el paciente ya cargado.']),
            '"Facturar" emite la factura electrónica del servicio de la cita.',
            '"Cancelar cita" abre una ventana que pide el "Motivo de la cancelación" (obligatorio, hasta 500 caracteres). La cita no se elimina: queda en el historial como cancelada y, si el correo está activo, se avisa al ' + pac + '. Cancelar una cita ya facturada NO anula su factura: hágalo aparte desde Facturación.',
            'Para mover una cita activa a otra fecha, hora o profesional, ábrala, cambie esos datos y guarde. El sistema revisa que no choque con otra cita ni con un bloqueo, y lo anota en el historial como reprogramación.',
            'Una cita Cancelada o que No asistió se puede reprogramar una sola vez: abra la cita y pulse "Reprogramar". Elija profesional, fecha y hora y pulse "Crear cita nueva". La cita original no cambia: se crea una cita nueva enlazada a ella, con el mismo ' + pac + ', servicio y tipo de visita. Cada una muestra el aviso "Reprogramada desde la cita del…" o "Reprogramada hacia la cita del…".',
            'En "Historial de la cita" se ve cada cambio: quién canceló o reprogramó (' + pac + ', clínica o sistema), cuándo, el motivo, y las fechas o profesionales anteriores y nuevos.',
            'Si la cita era un canje de "Sesión gratis (fidelidad)", cancelarla (o marcarla como No asistió) devuelve el premio a la tarjeta del ' + pac + '.'
          ]
        },
        {
          sub: 'Bloquear horarios',
          pasos: [
            'Pulse "Bloquear horario" para reservar un espacio sin citas (capacitación, asunto personal).',
            'Marque "Todo el día" o "Bloquear varios días" para vacaciones, con fecha de inicio y fin.',
            'Los bloqueos tampoco se ofrecen en las reservas en línea.',
            'La agenda no permite crear ni mover una cita a un horario que choque con un bloqueo.'
          ]
        }
      ]
    },
    !esLegal && {
      id: 'consultas',
      titulo: 'Consultas clínicas',
      intro: 'Registro de la atención de fisioterapia o nutrición y su reporte.',
      bloques: [
        ...(perfil === 'Ambas' ? [{
          sub: 'Elegir la especialidad',
          pasos: ['Desde "Nueva consulta" o "Iniciar consulta", elija arriba la especialidad: Fisioterapia o Nutrición. El formulario cambia según la que elija.']
        }] : []),
        ...(veFisio ? [{
          sub: 'Fisioterapia',
          img: perfil === 'Fisioterapia' ? f('consulta-form') : undefined,
          pasos: [
            'Registre el motivo de consulta, el diagnóstico médico o referencia y la intensidad del dolor (escala EVA 0-10).',
            'Marque las zonas de dolor en el mapa anatómico digital.',
            'Complete el examen físico: postura, palpación, fuerza (escala Daniels 0-5) y factores agravantes y atenuantes.',
            'Indique la prescripción: agentes físicos (TENS, ultrasonido…), ejercicio terapéutico, frecuencia e indicaciones.'
          ]
        }] : []),
        ...(veNutri ? [{
          sub: 'Nutrición',
          img: perfil === 'Fisioterapia' ? undefined : f('consulta-form'),
          pasos: [
            'Registre la antropometría (estatura, peso, circunferencias), la composición corporal y los exámenes de laboratorio.',
            'Complete la evaluación dietética y el estilo de vida (sueño, ejercicio, hábitos).',
            'El sistema calcula el IMC y la tasa metabólica basal; elija el factor de actividad y la prescripción calórica (déficit, mantenimiento o superávit).',
            'Ajuste la distribución de macronutrientes y diseñe el menú semanal, partiendo de una plantilla si lo desea.'
          ]
        }] : []),
        {
          sub: 'Guardar y reporte',
          img: perfil === 'Spa' ? undefined : f('reporte'),
          pasos: [
            'Pulse "Guardar consulta y ver reporte".',
            'En el reporte puede imprimirlo o guardarlo en PDF ("Imprimir / PDF"), enviarlo por correo al paciente y facturar la consulta.',
            '"Marcar como cerrada" finaliza la consulta; "Reabrir consulta" permite modificarla otra vez.'
          ]
        },
        {
          sub: 'Historial de citas',
          img: f('consultations'),
          pasos: [
            'Lista todas las consultas registradas, con buscador.',
            '"Ver reporte" abre el reporte; la papelera elimina la consulta (pide confirmación).'
          ]
        }
      ]
    },
    esLegal && {
      id: 'casos',
      titulo: 'Casos y documentos',
      intro: 'Control de los expedientes del despacho y de los documentos que debe aportar cada cliente.',
      bloques: [
        {
          sub: 'Crear un caso',
          img: f('casos'),
          pasos: [
            'Elija el cliente y escriba el título del caso (obligatorios).',
            'Agregue materia, número de expediente judicial y ubicación física de la carpeta.',
            'Pulse "Guardar". El estado puede ser Abierto o Cerrado.'
          ]
        },
        {
          sub: 'Documentos pendientes',
          pasos: [
            'Agregue cada documento requerido con su fecha límite.',
            'Defina cada cuántos días se le recuerda al cliente por correo los documentos pendientes.',
            'Los documentos pendientes y vencidos se muestran en el Resumen.'
          ]
        }
      ]
    },
    {
      id: 'facturacion',
      titulo: 'Facturación electrónica',
      intro: 'Emisión y control de comprobantes electrónicos ante Hacienda.',
      bloques: [
        {
          sub: 'Emitir una factura',
          pasos: [
            `Desde una cita${esLegal ? '' : ' o desde el reporte de una consulta'}, pulse "Facturar".`,
            'Revise las líneas y el subtotal y elija la condición de venta: Contado o Crédito.',
            'De contado: elija el medio de pago (efectivo, tarjeta, cheque, transferencia o SINPE Móvil); con efectivo puede anotar el monto recibido para calcular el vuelto.',
            'A crédito: confirme el plazo en días (viene el de la empresa). Se crea automáticamente la cuenta por cobrar.',
            'Pulse "Emitir Factura". La opción "Modo prueba" genera el comprobante sin enviarlo a Hacienda.',
            'Si la clínica usa el programa de fidelidad, al emitir la factura o el tiquete de un servicio del programa se suma un sello al ' + pac + '. Si la factura se anula, el sello se revierte. Una cita canjeada como sesión gratis no se factura.'
          ]
        },
        {
          sub: 'Historial de comprobantes',
          img: f('facturacion'),
          pasos: [
            'Elija el mes y busque por consecutivo o cliente. Arriba ve las ventas netas sin IVA y el IVA cobrado del mes (con el mismo criterio del D-104), y cuántos comprobantes siguen sin respuesta o fueron rechazados por Hacienda.',
            'Ver / Imprimir / Reenviar: abre el comprobante, permite imprimirlo y enviarlo de nuevo al correo del cliente.',
            'Verificar estado con Hacienda: consulta si el comprobante fue aceptado o rechazado.',
            'Nota de Crédito parcial: rebaja una parte de la factura, indicando el motivo.',
            'Nota de Débito: aumenta el monto de una factura.',
            'Anular factura: emite una nota de crédito total con su motivo. Solo el Administrador puede anular.'
          ]
        },
        {
          sub: 'Cuentas por cobrar',
          pasos: [
            'Debajo del historial se listan las facturas a crédito, las vencidas primero, con los días que faltan o que lleva de atraso.',
            'Pulse el botón de abono para anotar un pago: indique el monto ("Cobrar saldo completo" llena el saldo exacto), el medio de pago (obligatorio), la fecha del pago (no puede ser futura ni anterior a la factura) y la referencia (por ejemplo, el número de SINPE).',
            'Si anula una factura que ya tenía abonos, o emite una Nota de Crédito por más de lo que el cliente debía, lo cobrado de más queda como "Saldo a favor" del cliente (también se muestra en el resumen de la parte superior).',
            'En "Saldos a favor", el Administrador puede "Aplicar a factura pendiente" (a otra factura del mismo cliente, queda como abono) o "Registrar devolución" (monto, medio de pago, fecha y referencia; el dinero se devuelve fuera del sistema). Si Hacienda rechaza la Nota de Crédito que lo originó y nadie lo había usado, el saldo se revierte solo.',
            'Si una factura rechazada se reenvía con clave nueva, su cuenta por cobrar toma la fecha nueva y conserva el mismo plazo en días.'
          ]
        }
      ]
    },
    {
      id: 'cxp',
      titulo: 'Cuentas por pagar y proveedores',
      intro: 'Registro de compras y gastos y de lo que se debe a cada proveedor. En el menú Finanzas, "Cuentas por Pagar" se despliega en tres pantallas: "Por pagar", "Recibidas" y "Proveedores".',
      bloques: [
        {
          sub: 'Proveedores',
          pasos: [
            'Abra la pantalla "Proveedores" para ver el directorio. Use el buscador para encontrar un proveedor por nombre, identificación o correo.',
            'Cada proveedor muestra su saldo pendiente, sus cuentas pendientes y el total comprado. Las cuentas anuladas no cuentan.',
            'Pulse "Ver cuentas" para abrir "Por pagar" ya filtrada por ese proveedor.',
            'Solo el Administrador crea o edita proveedores. Los demás perfiles consultan.',
            'Registre los proveedores antes de cargar sus facturas manuales.'
          ]
        },
        {
          sub: 'Registrar una compra',
          img: f('cxp'),
          pasos: [
            'En "Por pagar", pulse "Registrar Compra" y elija el tipo: "Gasto (sin inventario)" o "Compra de Artículos" (suma existencias al inventario).',
            'Indique proveedor, monto total con IVA, referencia y plazo de crédito en días (0 si es de contado).',
            'La identificación del proveedor debe calzar con su tipo (física 9 dígitos, jurídica 10, DIMEX 11-12, NITE 10); si no, sus facturas no dan crédito fiscal.',
            'También puede usar "Cargar Factura XML" para importar la compra desde el XML de la factura electrónica del proveedor. Se abre la misma ventana de clasificación que en "Recibidas".'
          ]
        },
        {
          sub: 'La lista de Por pagar',
          pasos: [
            'Use el buscador para encontrar una cuenta por proveedor o por número de factura.',
            'Filtre por mes y por proveedor. Los filtros se combinan con el estado (Todas, Al día, Vencidas, Pagadas, Anuladas).',
            'Cada cuenta muestra una etiqueta con la condición del impuesto de la compra.'
          ]
        },
        {
          sub: 'Facturas recibidas por correo',
          pasos: [
            'Si configuró el correo entrante, las facturas de sus proveedores llegan a la pantalla "Recibidas" como Pendientes. Pulse "Revisar correo ahora" para forzar una revisión inmediata.',
            'Arriba verá el resumen: cuántos comprobantes hay en el filtro, el monto total y cuántos están pendientes.',
            'Filtre por "Estado", por "Período" (los últimos 12 meses o "Rango personalizado") y con "Buscar" (emisor, cédula, consecutivo o clave). En el celular los filtros están en el desplegable "Filtros".',
            'Toque una factura para abrir su detalle completo: encabezado, emisor y receptor, líneas con CABYS e impuestos, resumen de Hacienda y el bloque "Para la contabilidad".',
            'Desde el detalle puede pulsar "Descargar XML" e "Imprimir".',
            'Pulse "Importar" para convertir la factura en cuenta por pagar, o "Descartar" si no corresponde (el motivo es opcional). Las facturas importadas tienen un enlace a su cuenta.'
          ]
        },
        {
          sub: 'Clasificar la compra al importar',
          pasos: [
            'Al importar, elija la condición del impuesto: "Genera crédito de IVA", "Crédito parcial de IVA", "Bien de capital" o "Gasto sin crédito fiscal".',
            'En "Crédito parcial de IVA" indique el monto acreditable. Debe ser mayor a 0 y menor al IVA del comprobante.',
            'En "Bien de capital" elija la categoría del activo y la fecha de inicio de uso. Esta compra no alimenta el inventario.',
            'Los tiquetes y los comprobantes sin receptor no dan crédito fiscal: solo puede elegir "Gasto sin crédito fiscal".',
            'La casilla "Esta compra alimenta el inventario" viene marcada solo si el comprobante es de mercancías. Desmárquela si es una compra de servicios.',
            'Las notas de crédito no se clasifican: rebajan la factura original.',
            'Revise el IVA acreditable que se muestra y pulse "Confirmar e importar".'
          ]
        },
        {
          sub: 'Pagos',
          pasos: [
            'Cada cuenta muestra su estado: Pendiente, Pagado, Vencido o Anulada.',
            'Pulse el botón de abono para anotar un pago parcial o total: indique monto, fecha, medio de pago y referencia ("Pagar saldo completo" llena el saldo exacto).',
            'Si un abono se registró por error, pulse "Revertir" junto al abono e indique el motivo; el monto vuelve al saldo y el abono queda tachado en el historial.'
          ]
        },
        {
          sub: 'Crédito fiscal, notas de crédito y anulación',
          pasos: [
            'Para acreditar IVA en una compra manual debe digitar la clave de 50 dígitos de la factura electrónica del proveedor (también indique la fecha de la factura); sin la clave el campo de IVA queda deshabilitado.',
            'Las notas de crédito del proveedor se cargan con "Cargar Factura XML" o desde "Recibidas": rebajan el saldo de la factura original y, si ya estaba pagada, queda un saldo a favor del proveedor.',
            'Pulse "Anular" para anular una cuenta completa (indique el motivo): se descuentan del inventario los artículos comprados, se revierten sus pagos y la cuenta sale del D-104 y del D-101. Si el período fiscal ya está cerrado, el sistema le pedirá confirmación.',
            'Solo el Administrador puede registrar, pagar, revertir o anular; el Contador consulta.'
          ]
        },
        {
          sub: 'Bienes de capital',
          pasos: [
            'Un equipo, mobiliario, vehículo o mejora de larga duración se marca como "Bien de capital (activo depreciable)" al registrar la compra, eligiendo su categoría y la fecha de inicio de uso (por omisión, la de la factura).',
            'En una cuenta ya registrada o importada, pulse "Clasificar como bien de capital" (o "Quitar clasificación"). Una cuenta clasificada muestra la etiqueta "Bien de capital".',
            'En el D-101 el bien no se deduce completo en el año de la compra: se deprecia por años con la tasa de su categoría. El crédito fiscal (IVA) del D-104 no cambia. Si el D-101 de un año afectado ya está cerrado, el sistema le pedirá confirmación.'
          ]
        }
      ]
    },
    {
      id: 'fiscales',
      titulo: 'Reportes fiscales',
      intro: 'Apoyo para preparar la declaración de IVA (D-104) y de renta (D-101).',
      bloques: [
        {
          sub: 'Uso',
          img: f('reportes-fiscales'),
          pasos: [
            'Elija el período (D-104) o el año fiscal (D-101).',
            'El D-104 muestra el débito fiscal de las ventas, el crédito fiscal de las compras y las ventas exentas. El desglose tiene una fila por cada código de tarifa de Hacienda usado en el período (13%, 4%, 2%, 1%, 0,5%, exento…), con su base e IVA.',
            'El D-101 calcula ventas netas, gastos deducibles, utilidad neta y el impuesto de renta estimado con los tramos del período (indica el decreto usado). Agregue los gastos anuales que no pasan por Cuentas por Pagar y pulse "Guardar gastos y recalcular" antes de presentar.',
            'Los bienes de capital (compras clasificadas como tales en Cuentas por Pagar) no entran como compras del año: el D-101 deduce su depreciación anual y los lista con su costo, tasa y depreciación acumulada. Las tasas las define el contador en la tabla de categorías de activos.',
            'Si los gastos superan a los ingresos, el D-101 muestra la pérdida del período y el impuesto queda en cero. Este sistema no traslada pérdidas a años futuros (confirme con su contador).',
            'Una persona jurídica con ingresos brutos sobre el tope del período paga la tarifa general en lugar de la escala reducida.',
            'Si hay comprobantes sin resolver en Hacienda, el sistema le avisa: verifíquelos antes de declarar.'
          ]
        }
      ],
      nota: 'Las cifras son una guía basada en lo registrado en el sistema; confirme siempre con su contador antes de presentar la declaración. En régimen simplificado el reporte es solo informativo. Los tramos de renta los actualiza el administrador de la plataforma cada año, cuando Hacienda publica el decreto.'
    },
    !esLegal && {
      id: 'reporteria',
      titulo: 'Reportería',
      intro: 'Indicadores de atención: pacientes atendidos, pacientes nuevos, sesiones completadas y tasa de asistencia.',
      bloques: [
        {
          sub: 'Uso',
          img: f('reporteria'),
          pasos: [
            'Elija vista mensual o un rango personalizado de fechas.',
            'Revise la tendencia mensual y el detalle por paciente.',
            'Pulse "Exportar CSV" para abrir los datos en Excel.'
          ]
        }
      ]
    },
    {
      id: 'perfil',
      titulo: 'Mi perfil',
      intro: 'Datos del profesional para las visitas a domicilio.',
      bloques: [
        {
          sub: 'Uso',
          img: f('mi-perfil'),
          pasos: [
            'Escriba su dirección principal y el tiempo máximo de traslado que acepta (en minutos).',
            'La agenda usa estos datos al programar visitas a domicilio.'
          ]
        }
      ]
    },
    {
      id: 'reservas',
      titulo: 'Reservas en línea',
      intro: `Página pública donde sus ${pacs} agendan una cita sin llamar.`,
      bloques: [
        {
          sub: 'Compartir el enlace',
          img: f('reservas-online'),
          pasos: [
            'Use "Copiar enlace" o "Compartir" para enviarlo por WhatsApp, redes sociales o correo, y "Ver página" para revisarla.',
            `El ${pac} elige profesional, servicio, tipo de visita (en ${esLegal ? 'oficina' : 'consultorio'} o a domicilio) y horario disponible, y escribe sus datos.`,
            'En Personalizar se define si las citas en línea se auto-confirman o requieren confirmación manual; las pendientes se cuentan en el menú de Agenda.',
            `En Personalizar, "Reservas en línea" permite aceptar ${esLegal ? 'oficina' : 'consultorio'} y domicilio, solo ${esLegal ? 'oficina' : 'consultorio'}, solo domicilio, o desactivarlas por completo. Solo afecta la página pública: desde la agenda se puede seguir agendando cualquier cita.`
          ]
        },
        {
          sub: 'Configuración de reservas',
          pasos: [
            'En Personalizar, sección "Reservas en línea", el bloque "Agenda y horarios de reserva" tiene estos campos: "Intervalo entre horarios" (cada cuántos minutos se ofrece un horario de inicio), "Duración de cita en consultorio" y "Duración de cita a domicilio" (se usan cuando la cita no tiene servicio), "Anticipación mínima" (minutos antes de la cita para poder reservar en línea), "Días máximos de adelanto" y "Traslado máximo por defecto" (el que se asigna a los profesionales nuevos).',
            'El bloque "Cancelar y reprogramar desde el enlace" tiene los interruptores "Permitir que el paciente cancele" y "Permitir que el paciente reprograme", y los campos "Anticipación mínima para cancelar" (horas), "Anticipación mínima para reprogramar" (horas) y "Máximo de reprogramaciones por cita".',
            'Cada campo indica su rango permitido. Estos datos se guardan junto con los de la empresa, con el botón del final.'
          ]
        },
        {
          sub: `Cancelar o reprogramar (el ${pac})`,
          pasos: [
            `El correo de confirmación trae el botón "Gestionar mi cita", y la pantalla final de la reserva muestra el mismo enlace (también puede enviarlo por WhatsApp con "Enviar el enlace por WhatsApp"). El enlace es personal: el ${pac} no debe compartirlo.`,
            `Ahí el ${pac} ve los datos de su cita. Con "Cancelar cita" debe escribir el motivo. Con "Reprogramar" elige profesional, día y horario libre y pulsa "Confirmar nuevo horario".`,
            'Solo puede cancelar o reprogramar una cita pendiente o confirmada, si la clínica lo permite en Personalizar, si faltan al menos las horas mínimas configuradas y, al reprogramar, si no superó el máximo de reprogramaciones.',
            `Si está fuera de plazo o la clínica no lo permite, la pantalla le explica el motivo y le muestra el botón "Escribir a la clínica por WhatsApp" (si hay un número configurado en Personalizar).`,
            `Una cita cancelada o que no asistió se puede reprogramar una sola vez desde el mismo enlace con "Elegir nueva fecha", siempre que la clínica permita reprogramar. Se crea una cita nueva y el enlace pasa a ser el de la cita nueva.`,
            'Cada cambio renueva el enlace: el anterior deja de funcionar y vale el del correo más reciente.',
            'El profesional recibe un aviso por correo de las citas nuevas, canceladas y reprogramadas (y el profesional anterior, si la cita cambió de profesional).'
          ]
        },
        {
          sub: 'Validaciones de la reserva en línea',
          pasos: [
            `No se acepta una reserva que choque con otra cita del mismo ${pac}.`,
            `Si la cédula pertenece a un ${pac} inactivo, no puede reservar en línea: debe comunicarse con ${esLegal ? 'el despacho' : 'la clínica'}.`
          ]
        }
      ]
    },
    {
      id: 'fidelidad',
      titulo: 'Tarjeta de fidelidad',
      intro: `Programa de tarjeta de sellos: los ${pacs} acumulan un sello por cada servicio facturado del programa y, al completar la tarjeta, ganan una sesión gratis.`,
      bloques: [
        {
          sub: 'Activar y crear programas',
          pasos: [
            'En Personalizar, sección "Fidelidad", el Administrador marca "Usar el programa de fidelidad en esta clínica". Mientras esté apagado no se suman sellos nuevos ni se muestran las tarjetas.',
            'Pulse "Nuevo programa" y complete "Nombre", "Descripción" (opcional, se ve en la tarjeta del ' + pac + '), "Sellos requeridos" (mínimo 2; son las sesiones pagadas antes del premio: por ejemplo, 9 si la décima sesión es gratis), "Vigencia de la tarjeta (meses)" (vacío si no vence), "Servicio que se regala", los "Servicios que suman sellos", los colores de la tarjeta y "Programa activo". Pulse "Guardar programa".',
            'Un servicio no puede sumar sellos en dos programas activos a la vez: el sistema lo avisa y debe quitarlo de uno de ellos.',
            'Mientras haya tarjetas en curso no se pueden cambiar los "Sellos requeridos". Use el botón de encendido de cada programa para activarlo o desactivarlo.',
            'Una tarjeta con vigencia que vence pasa a "Vencida" y pierde sus sellos; una tarjeta completa con premio pendiente no vence.'
          ]
        },
        {
          sub: 'Cómo se ganan sellos',
          pasos: [
            'El sello se suma al emitir la factura o el tiquete de un servicio del programa, no al marcar la cita como completada.',
            'Si la factura se anula (o se emite una nota de crédito total), el sello se revierte.',
            'Al completar la tarjeta, el premio queda pendiente. Si una factura trae más sellos de los necesarios, los sobrantes pasan a una tarjeta nueva.'
          ]
        },
        {
          sub: 'Canjear la sesión gratis',
          pasos: [
            `Cree la cita del servicio que se regala. Al abrirla, si el ${pac} tiene un premio disponible, aparece el aviso "Tiene una sesión gratis disponible" con el botón "Canjear sesión gratis".`,
            'Al confirmar, la cita queda completada como "Sesión gratis (fidelidad)", sin comprobante electrónico. Una cita canjeada no se puede facturar.',
            `También puede canjear desde la tarjeta del ${pac} con "Canjear sesión gratis" y "Registrar canje", eligiendo la cita.`,
            'Si la cita canjeada se cancela o se marca como No asistió, el premio vuelve a la tarjeta.'
          ]
        },
        {
          sub: `Panel del ${pac}`,
          pasos: [
            `En la lista de ${pacs}, el botón de regalo ("Fidelidad de" y el nombre) abre el panel de fidelidad. Solo aparece si el programa está activo.`,
            'Cada tarjeta muestra los sellos, su estado, la fecha de vencimiento y el "Historial" de movimientos (sellos, reversos, canjes y ajustes).',
            `"Copiar enlace" genera el enlace de la tarjeta web para que el ${pac} la consulte, y "WhatsApp" se lo envía a su teléfono.`,
            'Solo el Administrador puede usar "Ajustar sellos": indique cuántos sellos sumar o restar (negativo para quitar) y el "Motivo", que es obligatorio y queda en el historial.'
          ]
        },
        {
          sub: 'Tarjeta web del ' + pac,
          pasos: [
            `El enlace de la tarjeta abre una página pública, sin ingresar al sistema, donde el ${pac} ve su programa, sus sellos, cuántos le faltan, su fecha de vencimiento y un aviso si tiene una sesión gratis pendiente. Es personal: no debe compartirlo.`
          ]
        }
      ],
      nota: 'Apple Wallet es un servicio adicional con costo; lo activa el equipo de TuanisBooking.'
    },
    {
      id: 'problemas',
      titulo: 'Solución de problemas',
      intro: 'Situaciones frecuentes y qué hacer.',
      bloques: [
        {
          sub: 'Preguntas frecuentes',
          pasos: [
            'Una factura aparece como rechazada o sin respuesta: use "Verificar estado con Hacienda". Si fue rechazada, corrija el dato (por ejemplo, CABYS o cédula del cliente) y emita una nueva.',
            'No llegan los correos: revise la configuración SMTP; con Gmail u Outlook debe usar una contraseña de aplicación, no la contraseña normal.',
            'No se puede facturar un servicio: verifique que tenga código CABYS de 13 dígitos y que la firma digital esté configurada y vigente.',
            `No aparece un horario en la agenda o en reservas: revise el horario de atención, los bloqueos y, en reservas en línea, que ese tipo de reserva (${esLegal ? 'oficina' : 'consultorio'} o domicilio) no esté desactivado en Personalizar.`,
            'Olvidó la contraseña: use "¿Olvidó su contraseña?" en la pantalla de ingreso, o pida al Administrador que la cambie en Usuarios y Colaboradores.',
            `El enlace "Gestionar mi cita" ya no funciona: el enlace se renueva con cada cambio de la cita (reprogramación o cancelación). Use el del correo más reciente.`,
            `El ${pac} no puede cancelar o reprogramar en línea: puede estar fuera del plazo mínimo, haber alcanzado el máximo de reprogramaciones, o la opción estar desactivada en Personalizar, sección "Reservas en línea". Se le muestra el WhatsApp para contactar.`,
            'No puedo agregar un servicio a un programa de fidelidad: ya suma sellos en otro programa activo. Quítelo de ese programa o desactívelo primero.',
            'No se puede facturar una cita: si dice "Sesión gratis (fidelidad)", es un canje y no genera comprobante. Si fue un error, cancele la cita para devolver el premio a la tarjeta.'
          ]
        }
      ]
    }
  ];
  return lista.filter((s): s is Seccion => !!s);
};

interface Props {
  perfil: string;
  nombreEmpresa: string;
  themeColor: string;
  onClose: () => void;
}

export default function ManualUsuario({ perfil, nombreEmpresa, themeColor, onClose }: Props) {
  const contenido = secciones(perfil);
  // El índice usa scrollIntoView: un enlace #id rompería la navegación, que vive en el hash (#/manual)
  const irA = (id: string) => document.getElementById(`manual-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  // Sección resaltada en el índice lateral según el scroll
  const [activa, setActiva] = useState<string>(contenido[0]?.id ?? '');
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entradas) => {
        const visibles = entradas.filter(en => en.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visibles.length > 0) setActiva(visibles[0].target.id.replace('manual-', ''));
      },
      { rootMargin: '-80px 0px -65% 0px' }
    );
    contenido.forEach(s => {
      const el = document.getElementById(`manual-${s.id}`);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perfil]);

  return (
    // El notch lo cubre el header de la app; abajo se respeta la barra de inicio de iOS. En impresión sin relleno.
    <div className="bg-bg min-h-screen p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6 print:bg-white print:p-0 text-fg" style={{ '--brand': themeColor } as CSSProperties}>
      <div className="max-w-6xl mx-auto mb-6 bg-surface rounded-card border border-border shadow-xs p-3 sm:p-4 flex flex-wrap justify-between items-center gap-3 print:hidden">
        <div className="flex items-center gap-3 min-w-0">
          <Button variant="secondary" onClick={onClose} aria-label="Volver al inicio" icon={<ArrowLeft className="w-4 h-4" aria-hidden="true" />}>
            <span className="hidden sm:inline">Volver</span>
          </Button>
          <div className="min-w-0">
            <h2 className="text-body font-semibold text-fg">Manual de usuario</h2>
            <p className="text-xs text-fg-muted">Para descargarlo, pulse "Descargar PDF" y elija "Guardar como PDF"</p>
          </div>
        </div>
        <Button onClick={() => window.print()} icon={<Printer className="w-4 h-4" aria-hidden="true" />} className="w-full sm:w-auto">
          Descargar PDF
        </Button>
      </div>

      <div className="max-w-6xl mx-auto lg:grid lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-8 lg:items-start print:block">
        {/* Índice lateral (escritorio) */}
        <aside className="hidden lg:block print:hidden sticky top-6">
          <nav aria-label="Contenido del manual" className="bg-surface rounded-card border border-border shadow-xs p-3 max-h-[calc(100vh-3rem)] overflow-y-auto scrollbar-thin">
            <h2 className="px-2 pt-1 pb-2 text-xs font-semibold text-fg-muted">Contenido</h2>
            <ol className="space-y-0.5">
              {contenido.map((s, i) => {
                const actual = activa === s.id;
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => irA(s.id)}
                      aria-current={actual ? 'location' : undefined}
                      className={`w-full min-h-10 px-2.5 py-1.5 rounded-control text-left text-sm flex items-start gap-2 transition-colors ${
                        actual ? 'bg-brand-soft text-brand-ink font-semibold' : 'text-fg-muted hover:bg-surface-muted hover:text-fg'
                      }`}
                    >
                      <span className="tabular-nums text-xs mt-0.5 w-5 shrink-0">{i + 1}.</span>
                      <span>{s.titulo}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
        </aside>

        <article className="min-w-0 bg-surface rounded-panel border border-border shadow-sm p-4 min-[400px]:p-6 sm:p-10 space-y-10 print:border-none print:shadow-none print:p-0">
          <header className="border-b border-border pb-6">
            <p className="text-xs font-semibold text-brand-ink">TuanisBooking · {nombreEmpresa}</p>
            <h1 className="text-display font-semibold tracking-tight text-fg mt-1">Manual de usuario</h1>
            <p className="text-base text-fg-muted mt-2">Guía paso a paso de cada sección del sistema.</p>
          </header>

          {/* Índice en línea (móvil e impresión) */}
          <nav aria-label="Contenido del manual (resumen)" className="lg:hidden print:block print:break-after-page">
            <h2 className="text-body font-semibold text-fg mb-2">Contenido</h2>
            <ol className="grid sm:grid-cols-2 gap-x-6 gap-y-0.5 text-sm list-decimal pl-5 marker:text-fg-subtle">
              {contenido.map(s => (
                <li key={s.id}>
                  <button type="button" onClick={() => irA(s.id)} className="block min-h-10 text-fg-muted hover:text-brand-ink hover:underline underline-offset-2 text-left">{s.titulo}</button>
                </li>
              ))}
            </ol>
          </nav>

          {contenido.map((s, i) => (
            <section key={s.id} id={`manual-${s.id}`} className="scroll-mt-24 space-y-4 break-inside-avoid-page">
              <h2 className="text-title font-semibold tracking-tight text-fg">{i + 1}. {s.titulo}</h2>
              <p className="text-base leading-7 text-fg-muted max-w-prose">{s.intro}</p>
              {s.bloques.map(b => (
                <div key={b.sub} className="break-inside-avoid">
                  <h3 className="text-heading font-semibold text-fg mt-5 mb-2">{b.sub}</h3>
                  <ul className="list-disc pl-5 space-y-2 text-base leading-7 text-fg-muted marker:text-brand max-w-prose">
                    {b.pasos.map(p => <li key={p}>{p}</li>)}
                  </ul>
                  {b.img && (
                    <figure className="mt-4">
                      <img src={b.img} alt={`Pantalla: ${b.sub}`} width={1280} height={800} className="w-full h-auto rounded-card border border-border shadow-sm" />
                      <figcaption className="text-xs text-fg-subtle mt-2">{b.sub}</figcaption>
                    </figure>
                  )}
                </div>
              ))}
              {s.nota && (
                <p className="text-sm leading-6 text-warning bg-warning-soft border border-warning/25 rounded-card p-4">{s.nota}</p>
              )}
            </section>
          ))}
        </article>
      </div>
    </div>
  );
}
