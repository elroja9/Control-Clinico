import { describe, it, expect } from 'vitest';
import {
  renderRecordatorioDocumentosEmail,
  renderCitaEmail,
  renderCitaEmailProfesional,
  renderPasswordResetEmail,
  renderSolicitudDesbloqueoEmail,
  renderEmailPreviews,
  renderAvisoSuspensionMoraEmail
} from './emailTemplates';
import { defaultCompanies, defaultPatients, defaultUsers } from '../src/data/mockData';
import type { CasoLegal, DocumentoCaso, Cita, Company } from '../src/data/mockData';

const doc = (id: number, nombre: string, fechaLimite: string | null): DocumentoCaso =>
  ({ id, idCaso: 1, nombre, estado: 'PENDIENTE', folio: '', fechaLimite, fechaRecibido: null, notas: '' });

const caso: CasoLegal = {
  id: 1, idCompania: 1, idPaciente: 1, numeroExpediente: '24-000123-0180-FA', titulo: 'Divorcio', materia: 'Familia',
  estado: 'ABIERTO', ubicacionFisica: 'Archivador 2', recordatorioCadaDias: 7, ultimoRecordatorioEn: null,
  notas: '', creadoEn: '2026-10-01T00:00:00.000Z', juzgado: '', contraparte: '', honorariosPactados: null, modalidadHonorarios: null, honorariosIncluyenIva: true, documentos: [], actuaciones: [],
  resumen: { pactado: null, facturado: 0, cobrado: 0, porCobrar: 0, facturadoPrueba: 0, facturadoSinIva: 0, modalidad: null, nombreModalidad: null, calculo: 'MONTO', porFacturar: null, facturadoDeMas: null, consultasPorFacturar: null, facturas: [] }
};

describe('renderRecordatorioDocumentosEmail', () => {
  const pendientes = [doc(1, 'Cédula', '2026-10-30'), doc(2, '<script>x</script>', null)];
  const r = renderRecordatorioDocumentosEmail({ company: defaultCompanies[0], patient: defaultPatients[0], caso, pendientes });

  it('el asunto nombra el caso', () => expect(r.subject).toContain('Divorcio'));
  it('lista cada pendiente con su fecha límite', () => {
    expect(r.html).toContain('Cédula');
    expect(r.html).toContain('2026-10-30');
    expect(r.text).toContain('Cédula');
    expect(r.text).toContain('2026-10-30');
    expect(r.html).toContain('24-000123-0180-FA');
  });
  it('escapa el HTML de los nombres', () => {
    expect(r.html).not.toContain('<script>');
    expect(r.html).toContain('&lt;script&gt;');
  });
});

const clinica: Company = { ...defaultCompanies[0], whatsappReservas: '50688887777' };
const cita: Cita = {
  id: 10, idCompania: 1, idPaciente: 1, idUsuarioNutricionista: 1, fechaHora: '2026-12-02T09:00',
  duracionMinutos: 45, estadoCita: 'CONFIRMADA', notas: 'NOTA-INTERNA-SECRETA', tipoVisita: 'CONSULTORIO'
};
const domicilio: Cita = {
  ...cita, estadoCita: 'PROGRAMADA', tipoVisita: 'DOMICILIO',
  direccionDomicilio: 'Calle 5 & Av. 2', tiempoTrasladoMinutos: 20
};

describe('renderCitaEmail (paciente)', () => {
  it('confirmada: título, fecha larga, hora con duración y asunto con clínica', () => {
    const r = renderCitaEmail({ company: clinica, patient: defaultPatients[0], cita, tipoNotif: 'CONFIRMACION', servicio: 'Consulta', profesional: 'Dra. Mora' });
    expect(r.html).toContain('Su cita está confirmada');
    expect(r.html).toContain('miércoles 2 de diciembre de 2026');
    expect(r.html).toContain('9:00 a. m. a 9:45 a. m. (45 min)');
    expect(r.subject).toBe(`Cita confirmada · ${clinica.nombreComercial} · mié 2 dic, 9:00 a. m.`);
    expect(r.text).toContain('Servicio: Consulta');
    expect(r.html).toContain('Adjuntamos la cita para agregarla a su calendario');
    expect(r.html).toContain('¿Necesita cambiar su cita?');
    expect(r.html).toContain('https://wa.me/50688887777');
  });

  it('pendiente, reprogramada y cancelada usan su propio título', () => {
    const p = renderCitaEmail({ company: clinica, patient: defaultPatients[0], cita: domicilio, tipoNotif: 'CONFIRMACION' });
    expect(p.html).toContain('pendiente de confirmación');
    const m = renderCitaEmail({ company: clinica, patient: defaultPatients[0], cita, tipoNotif: 'MODIFICACION' });
    expect(m.html).toContain('Su cita fue reprogramada');
    const c = renderCitaEmail({ company: clinica, patient: defaultPatients[0], cita, tipoNotif: 'CANCELACION' });
    expect(c.html).toContain('Su cita fue cancelada');
    expect(c.html).toContain('Adjuntamos la cancelación');
  });

  it('no incluye las notas internas de la cita', () => {
    for (const tipoNotif of ['CONFIRMACION', 'MODIFICACION', 'CANCELACION'] as const) {
      const r = renderCitaEmail({ company: clinica, patient: defaultPatients[0], cita, tipoNotif });
      expect(r.html).not.toContain('NOTA-INTERNA-SECRETA');
      expect(r.text).not.toContain('NOTA-INTERNA-SECRETA');
      expect(r.html).not.toContain('Notas del Profesional');
    }
  });

  it('Antes / Ahora solo aparece si se recibe la fecha anterior', () => {
    const con = renderCitaEmail({ company: clinica, patient: defaultPatients[0], cita, tipoNotif: 'MODIFICACION', fechaAnterior: '2026-12-01T15:30' });
    expect(con.html).toContain('Antes');
    expect(con.html).toContain('Ahora');
    expect(con.html).toContain('martes 1 de diciembre de 2026, 3:30 p. m.');
    const sin = renderCitaEmail({ company: clinica, patient: defaultPatients[0], cita, tipoNotif: 'MODIFICACION' });
    expect(sin.html).not.toContain('Antes');
  });

  it('a domicilio muestra la dirección del paciente y el botón Cómo llegar escapado', () => {
    const r = renderCitaEmail({ company: clinica, patient: defaultPatients[0], cita: domicilio, tipoNotif: 'CONFIRMACION' });
    expect(r.html).toContain('Cómo llegar');
    expect(r.html).toContain('Calle 5 &amp; Av. 2');
    expect(r.html).toContain('query=Calle%205%20%26%20Av.%202');
    expect(r.html).toContain('A domicilio');
  });

  it('escapa el HTML del nombre del paciente', () => {
    const paciente = { ...defaultPatients[0], nombreCompleto: '<img src=x onerror=alert(1)>' };
    const r = renderCitaEmail({ company: clinica, patient: paciente, cita, tipoNotif: 'CONFIRMACION' });
    expect(r.html).not.toContain('<img src=x');
    expect(r.html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
});

describe('renderCitaEmailProfesional', () => {
  it('muestra badge, datos de contacto del paciente y notas del paciente', () => {
    const r = renderCitaEmailProfesional({ company: clinica, professional: defaultUsers[0], patient: defaultPatients[0], cita: domicilio, servicio: 'Consulta' });
    expect(r.html).toContain('Pendiente de confirmar');
    expect(r.html).toContain(defaultPatients[0].telefono);
    expect(r.html).toContain(defaultPatients[0].correoElectronico);
    expect(r.html).toContain('20 minutos');
    expect(r.html).toContain('NOTA-INTERNA-SECRETA');
    expect(r.text).toContain('Teléfono:');
  });

  it('Abrir agenda solo con URL http(s)', () => {
    const base = { company: clinica, professional: defaultUsers[0], patient: defaultPatients[0], cita };
    expect(renderCitaEmailProfesional({ ...base, agendaUrl: 'https://app.example.com/agenda' }).html).toContain('Abrir agenda');
    expect(renderCitaEmailProfesional(base).html).not.toContain('Abrir agenda');
    expect(renderCitaEmailProfesional({ ...base, agendaUrl: 'javascript:alert(1)' }).html).not.toContain('Abrir agenda');
  });
});

describe('emailShell (vía plantillas)', () => {
  it('sobre un color de marca claro el texto del encabezado es oscuro', () => {
    const clara = { ...clinica, colorPrimario: '#fde68a', logoUrl: '' };
    const r = renderCitaEmail({ company: clara, patient: defaultPatients[0], cita, tipoNotif: 'CONFIRMACION' });
    expect(r.html).toMatch(/data-marca="nombre" style="color:#1e293b/);
  });

  it('sobre un color de marca oscuro el texto del encabezado es blanco', () => {
    const oscura = { ...clinica, colorPrimario: '#0f172a', logoUrl: '' };
    const r = renderCitaEmail({ company: oscura, patient: defaultPatients[0], cita, tipoNotif: 'CONFIRMACION' });
    expect(r.html).toMatch(/data-marca="nombre" style="color:#ffffff/);
  });

  it('un logo data: no se incrusta y se usa el nombre', () => {
    const conData = { ...clinica, logoUrl: 'data:image/png;base64,AAAA' };
    const r = renderCitaEmail({ company: conData, patient: defaultPatients[0], cita, tipoNotif: 'CONFIRMACION' });
    expect(r.html).not.toContain('data:image');
    expect(r.html).not.toContain('<img');
    expect(r.html).toContain(clinica.nombreComercial);
  });

  it('un logo http(s) público sí se usa', () => {
    const r = renderCitaEmail({ company: { ...clinica, logoUrl: 'https://cdn.example.com/logo.png' }, patient: defaultPatients[0], cita, tipoNotif: 'CONFIRMACION' });
    expect(r.html).toContain('<img src="https://cdn.example.com/logo.png"');
  });

  it('incluye preheader oculto, pie con datos de la clínica y nota de correo automático', () => {
    const r = renderCitaEmail({ company: clinica, patient: defaultPatients[0], cita, tipoNotif: 'CONFIRMACION' });
    expect(r.html).toContain('display:none');
    expect(r.html).toContain(clinica.identificacion);
    expect(r.html).toContain('Este es un correo automático');
    expect(r.text).toContain('Este es un correo automático');
  });
});

describe('renderPasswordResetEmail', () => {
  it('destaca la clave en bloque monoespaciado, la escapa e indica que se pedirá una contraseña propia', () => {
    const r = renderPasswordResetEmail({ company: clinica, user: defaultUsers[0], nuevaContrasena: 'a<b>"c' });
    expect(r.html).toContain('Consolas');
    expect(r.html).toContain('a&lt;b&gt;&quot;c');
    expect(r.html).toContain('crear una contraseña propia');
    expect(r.html).toContain('deberá crear una propia');
    expect(r.text).toContain('crear una contraseña propia');
    expect(r.html).not.toContain('cambiarla');
    expect(r.text).toContain('Contraseña Temporal: a<b>"c');
  });

  it('evita que iOS enlace la clave y la deja seleccionable de un toque, sin espacios alrededor', () => {
    const r = renderPasswordResetEmail({ company: clinica, user: defaultUsers[0], nuevaContrasena: 'Ab7kQ2mP' });
    expect(r.html).toContain('<meta name="format-detection" content="telephone=no,date=no,address=no,email=no,url=no" />');
    expect(r.html).toContain('<meta name="x-apple-disable-message-reformatting" />');
    expect(r.html).toContain('<span style="-webkit-user-select:all;user-select:all;">Ab7kQ2mP</span>');
    expect(r.html).toMatch(/letter-spacing:0;[^"]*"><span /);
    expect(r.html).not.toContain('letter-spacing:2px');
  });

  it('por defecto (origen usuario) conserva el texto de solicitud', () => {
    const r = renderPasswordResetEmail({ company: clinica, user: defaultUsers[0], nuevaContrasena: 'Abc23456' });
    expect(r.html).toContain('Recibimos una solicitud para restablecer la contraseña de su cuenta.');
    expect(r.html).not.toContain('equipo de soporte de la plataforma');
    expect(r.text).not.toContain('equipo de soporte de la plataforma');
  });

  it('con origen plataforma indica que lo restableció el soporte', () => {
    const r = renderPasswordResetEmail({ company: clinica, user: defaultUsers[0], nuevaContrasena: 'Abc23456', origen: 'plataforma' });
    const frase = 'El equipo de soporte de la plataforma restableció la contraseña de su cuenta.';
    expect(r.html).toContain(frase);
    expect(r.text).toContain(frase);
    expect(r.html).not.toContain('Recibimos una solicitud');
    expect(r.html).toContain('crear una contraseña propia');
    expect(r.text).toContain('Contraseña Temporal: Abc23456');
  });
});

describe('renderSolicitudDesbloqueoEmail', () => {
  const usuario = { ...defaultUsers[0], nombre: 'Ana <b>Pérez</b>', usuario: 'ana"x', correo: 'ana@x.com' };

  it('indica quién solicita, que no se desbloqueó y cómo hacerlo, escapando el HTML', () => {
    const r = renderSolicitudDesbloqueoEmail({ company: clinica, user: usuario, destinatarioNombre: 'Luis <i>' });
    expect(r.subject).toContain('Solicitud de desbloqueo');
    expect(r.html).toContain('Ana &lt;b&gt;Pérez&lt;/b&gt;');
    expect(r.html).not.toContain('<b>Pérez</b>');
    expect(r.html).toContain('ana&quot;x');
    expect(r.html).toContain('Luis &lt;i&gt;');
    expect(r.html).toContain('ana@x.com');
    expect(r.html).toContain('NO lo ha desbloqueado');
    expect(r.html).toContain('Usuarios y colaboradores');
    expect(r.html).toContain('Gestionar usuarios');
    expect(r.html).toContain('ignore este correo');
  });

  it('no incluye contraseñas ni enlaces', () => {
    const r = renderSolicitudDesbloqueoEmail({ company: clinica, user: usuario });
    expect(r.html).not.toMatch(/contraseña temporal/i);
    expect(r.html).not.toMatch(/restablec|enlace/i);
    expect(r.text).not.toMatch(/https?:\/\//i);
  });

  it('el texto plano trae los datos sin escapar y el aviso de correo automático', () => {
    const r = renderSolicitudDesbloqueoEmail({ company: clinica, user: usuario });
    expect(r.text).toContain('Nombre: Ana <b>Pérez</b>');
    expect(r.text).toContain('Usuario: ana"x');
    expect(r.text).toContain('NO lo ha desbloqueado');
    expect(r.text).toContain('Este es un correo automático');
    expect(r.html).toContain('Estimado(a) administrador(a),');
  });
});

describe('renderEmailPreviews', () => {
  it('devuelve una vista previa por plantilla con html completo', () => {
    const previews = renderEmailPreviews();
    expect(previews.length).toBeGreaterThanOrEqual(10);
    for (const p of previews) {
      expect(p.nombre).toBeTruthy();
      expect(p.subject).toBeTruthy();
      expect(p.html).toContain('<!doctype html>');
    }
  });
});

describe('renderAvisoSuspensionMoraEmail', () => {
  const plataforma = { ...defaultCompanies[0], nombreComercial: 'TuanisBooking' } as Company;
  const clinica = { ...defaultCompanies[0], nombreComercial: 'Clínica <Demo>' } as Company;

  it('indica días de atraso, plazo y saldo vencido, con el nombre escapado', () => {
    const r = renderAvisoSuspensionMoraEmail({ platformCompany: plataforma, tenantCompany: clinica, diasMora: 25, diasHastaSuspension: 5, saldoVencido: 25000, moneda: 'CRC' });
    expect(r.subject).toContain('Aviso de suspensión por mora');
    expect(r.text).toContain('25 días de atraso');
    expect(r.text).toContain('se suspenderá en 5 días');
    expect(r.text).toMatch(/Saldo vencido: ₡25/);
    expect(r.html).toContain('Clínica &lt;Demo&gt;');
    expect(r.html).not.toContain('Clínica <Demo>');
  });

  it('sin plazo restante avisa la suspensión inminente y usa US$ en dólares', () => {
    const r = renderAvisoSuspensionMoraEmail({ platformCompany: plataforma, tenantCompany: clinica, diasMora: 1, diasHastaSuspension: 0, saldoVencido: 50, moneda: 'USD' });
    expect(r.text).toContain('1 día de atraso');
    expect(r.text).toContain('próximas horas');
    expect(r.text).toContain('US$50');
  });
});
