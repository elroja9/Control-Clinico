import { describe, it, expect } from 'vitest';
import { rutaPermitidaConCambioPendiente as ok } from './cambioObligatorio';

describe('rutaPermitidaConCambioPendiente', () => {
  it('permite la lista blanca', () => {
    expect(ok('GET', '/api/me')).toBe(true);
    expect(ok('GET', '/api/me/politica-contrasena')).toBe(true);
    expect(ok('POST', '/api/me/contrasena')).toBe(true);
    expect(ok('POST', '/api/logout')).toBe(true);
    expect(ok('POST', '/api/login')).toBe(true);
    expect(ok('POST', '/api/forgot-password')).toBe(true);
    expect(ok('POST', '/api/solicitar-desbloqueo')).toBe(true);
    expect(ok('GET', '/api/solicitar-desbloqueo')).toBe(false);
    expect(ok('GET', '/api/db-status')).toBe(true);
    expect(ok('GET', '/api/public/algo')).toBe(true);
    expect(ok('POST', '/api/public/a/b')).toBe(true);
  });

  it('deniega el resto de la API', () => {
    expect(ok('GET', '/api/users')).toBe(false);
    expect(ok('POST', '/api/users')).toBe(false);
    expect(ok('GET', '/api/companies')).toBe(false);
    expect(ok('GET', '/api/patients')).toBe(false);
    expect(ok('GET', '/api/saas/usuarios')).toBe(false);
    expect(ok('POST', '/api/saas/usuarios/1/restablecer-contrasena')).toBe(false);
  });

  it('normaliza mayúsculas, barra final y método', () => {
    expect(ok('GET', '/API/Me')).toBe(true);
    expect(ok('GET', '/api/me/')).toBe(true);
    expect(ok('post', '/api/ME/Contrasena')).toBe(true);
    expect(ok('GET', '/API/Patients')).toBe(false);
  });

  it('decodifica % y rechaza codificación rota', () => {
    expect(ok('GET', '/api/m%65')).toBe(true);
    expect(ok('GET', '/api/%75sers')).toBe(false);
    expect(ok('GET', '/api/me%')).toBe(false);
    expect(ok('GET', '/api/%E0%A4%A')).toBe(false);
  });

  it('rechaza el método equivocado', () => {
    expect(ok('GET', '/api/me/contrasena')).toBe(false);
    expect(ok('POST', '/api/me')).toBe(false);
    expect(ok('GET', '/api/logout')).toBe(false);
    expect(ok('GET', '/api/login')).toBe(false);
    expect(ok('POST', '/api/db-status')).toBe(false);
  });

  it('rechaza travesías y rutas no /api', () => {
    expect(ok('GET', '/api/public/../users')).toBe(false);
    expect(ok('GET', '/api/public/%2e%2e/users')).toBe(false);
    expect(ok('GET', '/api/public/a/../../users')).toBe(false);
    expect(ok('GET', '/api/public/..')).toBe(false);
    expect(ok('GET', '/api/publicx')).toBe(false);
    expect(ok('GET', '/api/public')).toBe(false);
    expect(ok('GET', '/')).toBe(false);
    expect(ok('GET', '')).toBe(false);
  });
});
