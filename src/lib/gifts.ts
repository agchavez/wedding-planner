/**
 * Regalos recibidos: validación y totales. Sin dependencias de servidor, para usarlo igual en
 * el cliente, en las server actions y en el servidor MCP. Los regalos van aparte del
 * presupuesto (los aportes son lo que lo forma).
 */
import { cleanName } from "@/lib/catalog";
import { parseDateOnly } from "@/lib/format";

export const GIFT_KINDS = [
  { value: "transfer", label: "Transferencia" },
  { value: "envelope", label: "Sobre o efectivo" },
  { value: "item", label: "Objeto" },
] as const;

export type GiftKind = (typeof GIFT_KINDS)[number]["value"];

export const GIFT_NAME_MAX = 120;
export const GIFT_TEXT_MAX = 500;
const AMOUNT_MAX = 1_000_000_000;

export function giftKindLabel(kind: string) {
  return GIFT_KINDS.find((k) => k.value === kind)?.label ?? kind;
}

export type GiftInput = {
  guestId?: string | null;
  giverName?: string;
  kind?: string;
  amount?: number;
  accountId?: string | null;
  description?: string;
  /** "AAAA-MM-DD"; vacío = sin fecha. */
  date?: string;
  notes?: string;
};

export type GiftData = {
  guestId: string | null;
  giverName: string;
  kind: GiftKind;
  amount: number;
  description: string;
  accountId: string | null;
  date: Date | null;
  notes: string;
};

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * Valida y normaliza un regalo. `guestName` es el nombre del invitado de `guestId` ya buscado
 * en la boda: sin él, la referencia se descarta.
 */
export function parseGift(input: GiftInput, guestName?: string): { ok: true; data: GiftData } | { ok: false; error: string } {
  const kind = GIFT_KINDS.find((k) => k.value === input.kind)?.value;
  if (!kind) return { ok: false, error: "Tipo de regalo no válido." };

  const giverName = (cleanName(input.giverName) || cleanName(guestName)).slice(0, GIFT_NAME_MAX);
  if (!giverName) return { ok: false, error: "Indica quién hizo el regalo." };

  const isItem = kind === "item";
  const description = (input.description ?? "").trim().slice(0, GIFT_TEXT_MAX);
  if (isItem && !description) return { ok: false, error: "Describe el objeto que regalaron." };

  const amount = isItem ? 0 : cents(input.amount ?? 0);
  if (!isItem && !(amount > 0 && amount <= AMOUNT_MAX)) return { ok: false, error: "Escribe un monto mayor que cero." };

  const accountId = isItem || !input.accountId || input.accountId === "none" ? null : input.accountId;

  return {
    ok: true,
    data: {
      guestId: guestName && input.guestId ? input.guestId : null,
      giverName,
      kind,
      amount,
      description,
      accountId,
      date: parseDateOnly(input.date),
      notes: (input.notes ?? "").trim().slice(0, GIFT_TEXT_MAX),
    },
  };
}

type Money = { amount: number; accountId: string | null };

/**
 * Totales de los regalos y, por cuenta, lo recibido frente a lo pagado. La diferencia no es el
 * saldo del banco: la app no conoce el saldo inicial.
 */
export function summarizeGifts(gifts: (Money & { kind: string })[], accounts: { id: string; name: string }[], payments: Money[]) {
  const money = gifts.filter((g) => g.kind !== "item");
  const sum = (xs: Money[]) => cents(xs.reduce((n, x) => n + x.amount, 0));
  const known = new Set(accounts.map((a) => a.id));
  return {
    totalMoney: sum(money),
    moneyCount: money.length,
    itemCount: gifts.length - money.length,
    unassigned: sum(money.filter((g) => !g.accountId || !known.has(g.accountId))),
    accounts: accounts.map(({ id, name }) => {
      const received = sum(money.filter((g) => g.accountId === id));
      const paid = sum(payments.filter((p) => p.accountId === id));
      return { id, name, received, paid, difference: cents(received - paid) };
    }),
  };
}
