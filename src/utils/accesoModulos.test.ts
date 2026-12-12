import { describe, it, expect } from 'vitest';
import { normalizarModulos, tabPermitidaPorModulos, tabDeAterrizaje, moduloAplicaAPerfil, aplicarSeleccion } from './accesoModulos';

describe('moduloAplicaAPerfil', () => {
  it('casos solo aplica a un despacho', () => {
    expect(moduloAplicaAPerfil('casos', 'Legal')).toBe(true);
    expect(moduloAplicaAPerfil('casos', 'Ambas')).toBe(false);
  });

  it('citas y reportería no aplican a un despacho', () => {
    expect(moduloAplicaAPerfil('consultations', 'Legal')).toBe(false);
    expect(moduloAplicaAPerfil('reporteria', 'Legal')).toBe(false);
    expect(moduloAplicaAPerfil('reporteria', 'Nutrición')).toBe(true);
    expect(moduloAplicaAPerfil('reporteria', undefined)).toBe(true);
  });

  it('el resto aplica siempre', () => {
    expect(moduloAplicaAPerfil('facturacion', 'Legal')).toBe(true);
  });
});

describe('aplicarSeleccion', () => {
  it('marcar agrega los visibles y conserva los ocultos', () => {
    expect(aplicarSeleccion(['casos'], ['facturacion', 'cxp'], true)).toEqual(['casos', 'facturacion', 'cxp']);
  });

  it('desmarcar quita solo los visibles', () => {
    expect(aplicarSeleccion(['casos', 'facturacion'], ['facturacion', 'cxp'], false)).toEqual(['casos']);
  });

  it('marcar no duplica los que ya estaban', () => {
    expect(aplicarSeleccion(['facturacion'], ['facturacion', 'cxp'], true)).toEqual(['facturacion', 'cxp']);
  });
});

const CANDIDATAS = ['dashboard', 'patients', 'agenda', 'facturacion', 'cxp', 'branding'];

describe('normalizarModulos', () => {
  it('devuelve null si no es una lista (servidor anterior)', () => {
    expect(normalizarModulos(undefined)).toBeNull();
    expect(normalizarModulos(null)).toBeNull();
    expect(normalizarModulos('facturacion')).toBeNull();
  });

  it('descarta valores que no son módulos', () => {
    expect(normalizarModulos(['facturacion', 'inventado', 3, 'cxp'])).toEqual(['facturacion', 'cxp']);
  });

  it('una lista vacía se conserva (sin acceso a ningún módulo)', () => {
    expect(normalizarModulos([])).toEqual([]);
  });
});

describe('tabPermitidaPorModulos', () => {
  it('sin información de módulos permite todo', () => {
    expect(tabPermitidaPorModulos('facturacion', null)).toBe(true);
  });

  it('solo permite los módulos indicados', () => {
    expect(tabPermitidaPorModulos('facturacion', ['facturacion'])).toBe(true);
    expect(tabPermitidaPorModulos('patients', ['facturacion'])).toBe(false);
  });

  it('mi-perfil, manual y saas-admin nunca se filtran', () => {
    for (const tab of ['mi-perfil', 'manual', 'saas-admin']) {
      expect(tabPermitidaPorModulos(tab, [])).toBe(true);
    }
  });

  it('una pestaña desconocida no se permite si hay lista de módulos', () => {
    expect(tabPermitidaPorModulos('otra', ['facturacion'])).toBe(false);
  });
});

describe('tabDeAterrizaje', () => {
  it('conserva la pestaña si está permitida', () => {
    expect(tabDeAterrizaje('agenda', ['agenda'], CANDIDATAS)).toBe('agenda');
  });

  it('cae en la primera permitida en el orden del menú', () => {
    expect(tabDeAterrizaje('patients', ['cxp', 'facturacion'], CANDIDATAS)).toBe('facturacion');
  });

  it('sin ningún módulo va a mi-perfil', () => {
    expect(tabDeAterrizaje('dashboard', [], CANDIDATAS)).toBe('mi-perfil');
  });

  it('sin información de módulos no cambia nada', () => {
    expect(tabDeAterrizaje('patients', null, CANDIDATAS)).toBe('patients');
  });
});
