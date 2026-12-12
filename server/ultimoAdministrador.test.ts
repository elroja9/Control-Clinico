import { describe, it, expect } from "vitest";
import { decidirUltimoAdministrador, otrosAdministradores, MENSAJE_ULTIMO_ADMINISTRADOR } from "./ultimoAdministrador";

const admin = { rol: "Administrador", activo: true, idCompania: 5 };

describe("decidirUltimoAdministrador", () => {
  it("rechaza quitar el rol al único Administrador activo", () => {
    const d = decidirUltimoAdministrador({ existente: admin, nuevo: { ...admin, rol: "Profesional" }, otrosAdministradoresActivos: 0 });
    expect(d.permitido).toBe(false);
    expect(d.error).toBe(MENSAJE_ULTIMO_ADMINISTRADOR);
  });
  it("rechaza desactivar al único Administrador activo", () => {
    expect(decidirUltimoAdministrador({ existente: admin, nuevo: { ...admin, activo: false }, otrosAdministradoresActivos: 0 }).permitido).toBe(false);
  });
  it("rechaza moverlo a otra empresa si era el único", () => {
    expect(decidirUltimoAdministrador({ existente: admin, nuevo: { ...admin, idCompania: 9 }, otrosAdministradoresActivos: 0 }).permitido).toBe(false);
  });
  it("permite el cambio si queda otro Administrador activo", () => {
    expect(decidirUltimoAdministrador({ existente: admin, nuevo: { ...admin, rol: "Contador" }, otrosAdministradoresActivos: 1 }).permitido).toBe(true);
    expect(decidirUltimoAdministrador({ existente: admin, nuevo: { ...admin, activo: false }, otrosAdministradoresActivos: 2 }).permitido).toBe(true);
  });
  it("permite editarlo sin quitarle el cargo", () => {
    expect(decidirUltimoAdministrador({ existente: admin, nuevo: { ...admin }, otrosAdministradoresActivos: 0 }).permitido).toBe(true);
  });
  it("las altas y los usuarios que no eran Administrador activo siempre pasan", () => {
    expect(decidirUltimoAdministrador({ existente: null, nuevo: { ...admin, rol: "Profesional" }, otrosAdministradoresActivos: 0 }).permitido).toBe(true);
    expect(decidirUltimoAdministrador({ existente: { ...admin, rol: "Profesional" }, nuevo: { ...admin, activo: false }, otrosAdministradoresActivos: 0 }).permitido).toBe(true);
    // Un Administrador ya inactivo que se reasigna no deja a nadie sin cargo.
    expect(decidirUltimoAdministrador({ existente: { ...admin, activo: false }, nuevo: { ...admin, rol: "Contador" }, otrosAdministradoresActivos: 0 }).permitido).toBe(true);
  });
});

describe("otrosAdministradores", () => {
  it("no cuenta al usuario afectado", () => {
    expect(otrosAdministradores([3, 7], 3)).toBe(1);
    expect(otrosAdministradores([3], 3)).toBe(0);
    expect(otrosAdministradores([], 3)).toBe(0);
    expect(otrosAdministradores([3, 7], 99)).toBe(2);
  });
});
