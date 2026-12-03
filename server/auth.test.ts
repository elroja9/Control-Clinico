import { describe, it, expect } from 'vitest';
import { hashPassword, passwordMatchesTolerante } from './auth';

describe('passwordMatchesTolerante', () => {
  const hash = hashPassword('Clave1234');

  it('acepta la contraseña tal cual y devuelve esa variante', () => {
    expect(passwordMatchesTolerante(hash, 'Clave1234')).toBe('Clave1234');
  });

  it('acepta la contraseña con espacios sobrantes y devuelve la recortada', () => {
    expect(passwordMatchesTolerante(hash, ' Clave1234 ')).toBe('Clave1234');
    expect(passwordMatchesTolerante(hash, 'Clave1234\t\n')).toBe('Clave1234');
  });

  it('si la guardada tiene espacios y se digita igual, coincide tal cual', () => {
    const conEspacio = hashPassword('Clave1234 ');
    expect(passwordMatchesTolerante(conEspacio, 'Clave1234 ')).toBe('Clave1234 ');
  });

  it('rechaza contraseñas incorrectas, vacías o con espacios internos distintos', () => {
    expect(passwordMatchesTolerante(hash, 'otra')).toBeNull();
    expect(passwordMatchesTolerante(hash, '   ')).toBeNull();
    expect(passwordMatchesTolerante(hash, '')).toBeNull();
    expect(passwordMatchesTolerante(hash, 'Clave 1234')).toBeNull();
  });

  it('funciona con contraseñas heredadas en texto plano', () => {
    expect(passwordMatchesTolerante('abc123', ' abc123')).toBe('abc123');
    expect(passwordMatchesTolerante('abc123', 'abc124')).toBeNull();
  });

  it('recorta NBSP y caracteres invisibles de formato en los extremos', () => {
    expect(passwordMatchesTolerante('87654321', ' 87654321 ')).toBe('87654321');
    expect(passwordMatchesTolerante('87654321', '​87654321')).toBe('87654321');
    expect(passwordMatchesTolerante('87654321', '‭87654321‬')).toBe('87654321');
    expect(passwordMatchesTolerante('87654321', '⁦⁠87654321﻿­')).toBe('87654321');
    expect(passwordMatchesTolerante('87654321', '‎87654321‏')).toBe('87654321');
  });

  describe('contraseña temporal', () => {
    it('quita separadores internos que añade el formato de teléfono', () => {
      expect(passwordMatchesTolerante('87654321', '8765 4321', true)).toBe('87654321');
      expect(passwordMatchesTolerante('87654321', '8765-4321', true)).toBe('87654321');
      expect(passwordMatchesTolerante('87654321', '8765 4321', true)).toBe('87654321');
      expect(passwordMatchesTolerante('87654321', '8765​4321', true)).toBe('87654321');
      expect(passwordMatchesTolerante('87654321', '‭8765 4321‬', true)).toBe('87654321');
      expect(passwordMatchesTolerante('87654321', '(8765) 4321', true)).toBe('87654321');
    });

    it('sigue rechazando una clave distinta', () => {
      expect(passwordMatchesTolerante('87654321', '8765 4322', true)).toBeNull();
    });
  });

  describe('contraseña propia (esTemporal = false)', () => {
    it('NO quita separadores internos', () => {
      expect(passwordMatchesTolerante('87654321', '8765 4321')).toBeNull();
      expect(passwordMatchesTolerante('87654321', '8765-4321', false)).toBeNull();
    });

    it('no afecta a una contraseña con espacios y símbolos internos', () => {
      const propia = hashPassword('mi clave-segura #9');
      expect(passwordMatchesTolerante(propia, 'mi clave-segura #9')).toBe('mi clave-segura #9');
      expect(passwordMatchesTolerante(propia, ' mi clave-segura #9 ')).toBe('mi clave-segura #9');
      expect(passwordMatchesTolerante(propia, 'miclavesegura9')).toBeNull();
    });
  });
});
