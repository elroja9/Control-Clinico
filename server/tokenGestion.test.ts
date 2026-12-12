import { describe, it, expect } from 'vitest';
import { generarTokenGestion, hashTokenGestion, enlaceGestionRelativo, enlaceGestionAbsoluto } from './tokenGestion';
import { esTokenGestionValido } from './citasReglas';

describe('token de gestión de la cita', () => {
  it('genera tokens de 64 hex distintos cada vez', () => {
    const a = generarTokenGestion();
    const b = generarTokenGestion();
    expect(esTokenGestionValido(a)).toBe(true);
    expect(a).not.toBe(b);
  });

  it('el hash es SHA-256 en hex, determinista y distinto del token', () => {
    const token = generarTokenGestion();
    const hash = hashTokenGestion(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(hashTokenGestion(token));
    expect(hash).not.toBe(token);
    // Vector conocido de SHA-256("abc").
    expect(hashTokenGestion('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('arma el enlace relativo y el absoluto solo con una URL pública http(s)', () => {
    const token = 'a'.repeat(64);
    expect(enlaceGestionRelativo(token)).toBe(`/agendar/gestion/${token}`);
    expect(enlaceGestionAbsoluto('https://clinica.example/', token)).toBe(`https://clinica.example/agendar/gestion/${token}`);
    expect(enlaceGestionAbsoluto('', token)).toBeNull();
    expect(enlaceGestionAbsoluto(undefined, token)).toBeNull();
    expect(enlaceGestionAbsoluto('javascript:alert(1)', token)).toBeNull();
  });
});
