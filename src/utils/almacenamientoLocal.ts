// Claves de localStorage que contienen datos de negocio o personales (pacientes, consultas,
// citas, usuarios, configuración SMTP, etc.). App.tsx las usa como caché local de respaldo
// cuando el servidor no responde; se deben borrar al salir para que en un equipo compartido
// el siguiente usuario del navegador no pueda leerlas.
// Las preferencias de interfaz (cc_primeros_pasos_*, secciones abiertas de configuración,
// fisio_selected_company_id) NO se incluyen aquí: no son datos sensibles y se conservan.
export const CLAVES_LOCALES_SENSIBLES = [
  'fisio_companies',
  'fisio_patients',
  'fisio_consultations',
  'fisio_users',
  'fisio_citas',
  'fisio_smtp_configs',
  'fisio_notification_logs',
  'fisio_calendar_blocks',
  'fisio_porcentajes_dieta',
  'fisio_plantillas_dieta',
  'fisio_servicios'
] as const;

/** Borra del navegador solo las claves con datos sensibles; las preferencias de UI se conservan. */
export function limpiarDatosLocalesSensibles(): void {
  for (const clave of CLAVES_LOCALES_SENSIBLES) {
    try {
      localStorage.removeItem(clave);
      sessionStorage.removeItem(clave);
    } catch {
      // Sin acceso al almacenamiento (modo privado o bloqueado): no hay nada que borrar.
    }
  }
}
