import { describe, expect, it } from "vitest";
import { parseGift, summarizeGifts, type GiftInput } from "@/lib/gifts";

const money: GiftInput = { giverName: "Tía Jenny", kind: "transfer", amount: 1500, accountId: "bac" };

function data(input: GiftInput, guestName?: string) {
  const result = parseGift(input, guestName);
  if (!result.ok) throw new Error(result.error);
  return result.data;
}

describe("parseGift", () => {
  it("guarda un regalo en dinero con su cuenta y fecha", () => {
    expect(data({ ...money, date: "2026-12-12", notes: "  Con cariño " })).toEqual({
      guestId: null,
      giverName: "Tía Jenny",
      kind: "transfer",
      amount: 1500,
      description: "",
      accountId: "bac",
      date: new Date("2026-12-12T12:00:00Z"),
      notes: "Con cariño",
    });
  });

  it("usa el nombre del invitado si no se escribe otro", () => {
    expect(data({ ...money, giverName: "", guestId: "g1" }, "Carlos Pérez")).toMatchObject({ guestId: "g1", giverName: "Carlos Pérez" });
  });

  it("respeta el nombre escrito aunque haya invitado", () => {
    expect(data({ ...money, giverName: "Familia Pérez", guestId: "g1" }, "Carlos Pérez").giverName).toBe("Familia Pérez");
  });

  it("descarta un invitado que no se encontró", () => {
    expect(data({ ...money, guestId: "borrado" }).guestId).toBeNull();
  });

  it("exige quién regala", () => {
    expect(parseGift({ ...money, giverName: "  " })).toEqual({ ok: false, error: "Indica quién hizo el regalo." });
  });

  it.each([0, -5, Number.NaN, undefined, 2_000_000_000])("rechaza el monto %s en un regalo de dinero", (amount) => {
    expect(parseGift({ ...money, amount })).toEqual({ ok: false, error: "Escribe un monto mayor que cero." });
  });

  it("redondea el monto a centavos", () => {
    expect(data({ ...money, amount: 10.005001 }).amount).toBe(10.01);
  });

  it.each(["", "none", undefined])("deja sin cuenta cuando llega %j", (accountId) => {
    expect(data({ ...money, accountId }).accountId).toBeNull();
  });

  it("un objeto no lleva monto ni cuenta", () => {
    expect(data({ ...money, kind: "item", description: " Licuadora " })).toMatchObject({ amount: 0, accountId: null, description: "Licuadora" });
  });

  it("un objeto exige decir qué es", () => {
    expect(parseGift({ ...money, kind: "item" })).toEqual({ ok: false, error: "Describe el objeto que regalaron." });
  });

  it("rechaza un tipo desconocido", () => {
    expect(parseGift({ ...money, kind: "bitcoin" })).toEqual({ ok: false, error: "Tipo de regalo no válido." });
  });
});

describe("summarizeGifts", () => {
  const accounts = [
    { id: "bac", name: "BAC" },
    { id: "cash", name: "Efectivo" },
  ];
  const gifts = [
    { kind: "transfer", amount: 1000.1, accountId: "bac" },
    { kind: "envelope", amount: 500.2, accountId: "bac" },
    { kind: "envelope", amount: 200, accountId: null },
    { kind: "transfer", amount: 50, accountId: "cuenta-borrada" },
    { kind: "item", amount: 0, accountId: null },
  ];
  const payments = [
    { amount: 300, accountId: "bac" },
    { amount: 80, accountId: "cash" },
    { amount: 999, accountId: null },
  ];
  const summary = summarizeGifts(gifts, accounts, payments);

  it("suma el dinero y cuenta los objetos", () => {
    expect(summary).toMatchObject({ totalMoney: 1750.3, moneyCount: 4, itemCount: 1 });
  });

  it("separa lo que no tiene cuenta, incluida una cuenta eliminada", () => {
    expect(summary.unassigned).toBe(250);
  });

  it("muestra recibido, pagado y diferencia por cuenta", () => {
    expect(summary.accounts).toEqual([
      { id: "bac", name: "BAC", received: 1500.3, paid: 300, difference: 1200.3 },
      { id: "cash", name: "Efectivo", received: 0, paid: 80, difference: -80 },
    ]);
  });
});
