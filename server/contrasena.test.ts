import { describe, it, expect } from "vitest";
import { politicaDesdeParametros, validarNuevaContrasena, crearLimiteIntentos, generarContrasenaTemporal } from "./contrasena";

const base = politicaDesdeParametros([
  { clave: "password_min_longitud", valor: "8" },
  { clave: "password_requiere_letras_numeros", valor: "1" },
  { clave: "password_intentos_max", valor: "3" },
  { clave: "password_intentos_ventana_min", valor: "15" },
]);

describe("politicaDesdeParametros", () => {
  it("lee los valores de la BD", () => {
    expect(base).toEqual({ minLongitud: 8, requiereLetrasYNumeros: true, intentosMax: 3, ventanaMin: 15 });
  });
  it("usa respaldo seguro con valores ausentes o inválidos", () => {
    const p = politicaDesdeParametros([{ clave: "password_min_longitud", valor: "2" }]);
    expect(p.minLongitud).toBe(8);
    expect(p.requiereLetrasYNumeros).toBe(true);
  });
  it("permite desactivar letras y números desde la BD", () => {
    expect(politicaDesdeParametros([{ clave: "password_requiere_letras_numeros", valor: "0" }]).requiereLetrasYNumeros).toBe(false);
  });
});

describe("validarNuevaContrasena", () => {
  it("acepta una contraseña que cumple", () => {
    expect(validarNuevaContrasena("Clinica2026", base)).toBeNull();
  });
  it("rechaza cortas, sin números o con espacios en los extremos", () => {
    expect(validarNuevaContrasena("ab1", base)).toMatch(/al menos 8/);
    expect(validarNuevaContrasena("solamenteletras", base)).toMatch(/letras y números/);
    expect(validarNuevaContrasena("12345678", base)).toMatch(/letras y números/);
    expect(validarNuevaContrasena(" Clinica2026", base)).toMatch(/espacios/);
  });
});

describe("generarContrasenaTemporal", () => {
  it("respeta la longitud pedida y cumple la política en muchas iteraciones", () => {
    for (let i = 0; i < 500; i++) {
      const c = generarContrasenaTemporal(10, base);
      expect(c).toHaveLength(10);
      expect(validarNuevaContrasena(c, base)).toBeNull();
      expect(c).toMatch(/[A-Za-z]/);
      expect(c).toMatch(/\d/);
    }
  });
  it("no usa caracteres ambiguos", () => {
    for (let i = 0; i < 300; i++) {
      expect(generarContrasenaTemporal(40, base)).toMatch(/^[A-HJ-NP-Za-km-z2-9]+$/);
    }
  });
  it("empieza siempre por letra y nunca tiene más de 3 dígitos seguidos", () => {
    for (let i = 0; i < 1000; i++) {
      const c = generarContrasenaTemporal(8 + (i % 20), base);
      expect(c).toMatch(/^[A-Za-z]/);
      expect(c).not.toMatch(/\d{4}/);
      expect(c).toMatch(/\d/);
    }
  });
  it("con la longitud mínima posible sigue cumpliendo las reglas", () => {
    const corta = { ...base, minLongitud: 6 };
    for (let i = 0; i < 500; i++) {
      const c = generarContrasenaTemporal(2, corta);
      expect(c).toHaveLength(6);
      expect(c).toMatch(/^[A-Za-z]/);
      expect(c).toMatch(/\d/);
      expect(c).not.toMatch(/\d{4}/);
    }
  });
  it("sube a la longitud mínima de la política si la pedida es menor", () => {
    const politica = { ...base, minLongitud: 14 };
    for (let i = 0; i < 100; i++) {
      const c = generarContrasenaTemporal(6, politica);
      expect(c).toHaveLength(14);
      expect(validarNuevaContrasena(c, politica)).toBeNull();
    }
  });
  it("aplica el tope de 128 caracteres", () => {
    const c = generarContrasenaTemporal(500, base);
    expect(c).toHaveLength(128);
    expect(validarNuevaContrasena(c, base)).toBeNull();
  });
  it("genera valores distintos entre llamadas", () => {
    const set = new Set(Array.from({ length: 50 }, () => generarContrasenaTemporal(12, base)));
    expect(set.size).toBe(50);
  });
});

describe("crearLimiteIntentos", () => {
  it("bloquea tras el máximo y se libera al pasar la ventana", () => {
    let t = 0;
    const lim = crearLimiteIntentos(() => t);
    for (let i = 0; i < 3; i++) lim.registrarFallo(1);
    expect(lim.bloqueado(1, base)).toBe(true);
    expect(lim.bloqueado(2, base)).toBe(false);
    t += 15 * 60_000;
    expect(lim.bloqueado(1, base)).toBe(false);
  });
});
