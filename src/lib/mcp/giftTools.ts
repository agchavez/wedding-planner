import "server-only";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { prisma } from "@/lib/prisma";
import { nameKey } from "@/lib/catalog";
import { formatMoney } from "@/lib/format";
import { GIFT_KINDS, GIFT_NAME_MAX, GIFT_TEXT_MAX, summarizeGifts, type GiftInput, type GiftKind } from "@/lib/gifts";
import { resolveGift } from "@/lib/giftsServer";
import { auth, dateOnly, editor, json, log, money, objectId, toDateOnlyValue, wedding } from "@/lib/mcp/shared";
import type { Account, Gift } from "@/generated/prisma";

/**
 * Herramientas MCP de regalos recibidos (dinero u objetos) y la cuenta donde quedó cada uno.
 * No tocan el presupuesto.
 */

const giftFields = {
  guestId: objectId.or(z.literal("")).optional().describe("Invitado que regala (id de list_guests); \"\" lo quita"),
  giverName: z.string().max(GIFT_NAME_MAX).optional().describe("Quién regala, si no es un invitado o se quiere otro nombre"),
  kind: z.enum(GIFT_KINDS.map((k) => k.value) as [GiftKind, ...GiftKind[]]).optional().describe("transfer (transferencia), envelope (sobre o efectivo) o item (objeto)"),
  amount: money.optional().describe("Obligatorio en transfer y envelope"),
  account: z.string().max(80).optional().describe("Cuenta donde quedó el dinero (nombre o id); \"\" = sin especificar"),
  description: z.string().max(GIFT_TEXT_MAX).optional().describe("Qué objeto es (obligatorio en item)"),
  date: dateOnly.optional(),
  notes: z.string().max(GIFT_TEXT_MAX).optional(),
};

type GiftArgs = z.infer<z.ZodObject<typeof giftFields>>;

function findAccount(accounts: Account[], value: string) {
  return accounts.find((a) => a.id === value || nameKey(a.name) === nameKey(value));
}

/** Convierte los argumentos (cuenta por nombre) en la entrada que valida resolveGift. */
function toInput({ account, ...args }: GiftArgs, accounts: Account[], base: GiftInput): GiftInput | { error: string } {
  const input: GiftInput = { ...base, ...args };
  if (account !== undefined) {
    const found = account ? findAccount(accounts, account) : undefined;
    if (account && !found) return { error: `No existe la cuenta "${account}". Cuentas: ${accounts.map((a) => a.name).join(", ") || "ninguna"}.` };
    input.accountId = found?.id ?? null;
  }
  return input;
}

function describeGift(g: Gift, accounts: Account[]) {
  return {
    id: g.id,
    giverName: g.giverName,
    guestId: g.guestId,
    kind: g.kind,
    amount: g.kind === "item" ? null : g.amount,
    description: g.description || null,
    account: accounts.find((a) => a.id === g.accountId)?.name ?? null,
    date: toDateOnlyValue(g.date) || null,
    notes: g.notes || null,
  };
}

const weddingAccounts = (weddingId: string) => prisma.account.findMany({ where: { weddingId }, orderBy: { name: "asc" } });

export function registerGiftTools(server: McpServer) {
  server.registerTool(
    "list_gifts",
    {
      title: "Regalos recibidos",
      description:
        "Regalos recibidos con quién los dio y en qué cuenta quedaron, más los totales: dinero recibido, sin cuenta y, por cuenta, recibido, pagado en gastos y la diferencia (no es el saldo del banco). Los filtros solo afectan a la lista.",
      inputSchema: z.object({
        kind: giftFields.kind,
        account: z.string().max(80).optional().describe("Nombre o id de una cuenta"),
        search: z.string().optional().describe("Texto en el nombre, objeto o notas"),
      }),
      annotations: { readOnlyHint: true },
    },
    async (args, ctx) => {
      const a = auth(ctx);
      const [w, gifts, accounts, expenses] = await Promise.all([
        wedding(a),
        prisma.gift.findMany({ where: { weddingId: a.weddingId }, orderBy: { createdAt: "desc" } }),
        weddingAccounts(a.weddingId),
        prisma.expense.findMany({ where: { weddingId: a.weddingId }, select: { id: true } }),
      ]);
      const payments = await prisma.expensePayment.findMany({ where: { expenseId: { in: expenses.map((e) => e.id) } } });
      const account = args.account ? findAccount(accounts, args.account) : undefined;
      if (args.account && !account) return json({ error: `No existe la cuenta "${args.account}".`, accounts: accounts.map((x) => x.name) });
      const q = args.search ? nameKey(args.search) : "";
      const filtered = gifts
        .filter((g) => !args.kind || g.kind === args.kind)
        .filter((g) => !account || g.accountId === account.id)
        .filter((g) => !q || nameKey(`${g.giverName} ${g.description} ${g.notes}`).includes(q));
      return json({
        currency: w.currency,
        summary: summarizeGifts(gifts, accounts, payments),
        count: filtered.length,
        gifts: filtered.map((g) => describeGift(g, accounts)),
      });
    }
  );

  server.registerTool(
    "add_gifts",
    {
      title: "Registrar regalos",
      description:
        "Registra uno o varios regalos recibidos (hasta 100 por llamada). Cada uno necesita kind y guestId o giverName. Los regalos van aparte del presupuesto: para dinero que deba sumarse a él usa manage_contribution.",
      inputSchema: z.object({ gifts: z.array(z.object(giftFields)).min(1).max(100) }),
    },
    async ({ gifts }, ctx) => {
      const a = editor(ctx);
      const [w, accounts] = await Promise.all([wedding(a), weddingAccounts(a.weddingId)]);
      const created: ReturnType<typeof describeGift>[] = [];
      const errors: { index: number; error: string }[] = [];
      for (const [index, args] of gifts.entries()) {
        const input = toInput(args, accounts, {});
        const result = "error" in input ? { ok: false as const, error: input.error } : await resolveGift(a.weddingId, input);
        if (!result.ok) {
          errors.push({ index, error: result.error });
          continue;
        }
        const g = await prisma.gift.create({ data: { weddingId: a.weddingId, ...result.data } });
        await log(a, "gift.create", `Registró un regalo de ${g.giverName}${g.kind === "item" ? "" : ` (${formatMoney(g.amount, w.currency)})`}`, g.id);
        created.push(describeGift(g, accounts));
      }
      return json({ created, errors });
    }
  );

  server.registerTool(
    "update_gift",
    {
      title: "Editar un regalo",
      description: "Cambia los datos de un regalo (giftId de list_gifts); solo se modifica lo que envíes.",
      inputSchema: z.object({ giftId: objectId, ...giftFields }),
    },
    async ({ giftId, ...args }, ctx) => {
      const a = editor(ctx);
      const existing = await prisma.gift.findFirst({ where: { id: giftId, weddingId: a.weddingId } });
      if (!existing) return json({ error: "Regalo no encontrado." });
      const accounts = await weddingAccounts(a.weddingId);
      const input = toInput(args, accounts, {
        guestId: existing.guestId,
        giverName: existing.giverName,
        kind: existing.kind,
        amount: existing.amount,
        // Una cuenta eliminada no debe impedir editar el resto del regalo.
        accountId: accounts.some((x) => x.id === existing.accountId) ? existing.accountId : null,
        description: existing.description,
        date: toDateOnlyValue(existing.date),
        notes: existing.notes,
      });
      if ("error" in input) return json({ error: input.error });
      // Al cambiar de invitado sin dar un nombre, se toma el del nuevo invitado.
      if (args.guestId && args.guestId !== existing.guestId && args.giverName === undefined) input.giverName = "";
      const result = await resolveGift(a.weddingId, input);
      if (!result.ok) return json({ error: result.error });
      const g = await prisma.gift.update({ where: { id: existing.id }, data: result.data });
      await log(a, "gift.update", `Editó el regalo de ${g.giverName}`, g.id);
      return json({ updated: describeGift(g, accounts) });
    }
  );

  server.registerTool(
    "delete_gifts",
    {
      title: "Eliminar regalos",
      description: "Elimina regalos registrados por sus ids. Confirma antes con la persona.",
      inputSchema: z.object({ giftIds: z.array(objectId).min(1).max(100) }),
      annotations: { destructiveHint: true },
    },
    async ({ giftIds }, ctx) => {
      const a = editor(ctx);
      const { count } = await prisma.gift.deleteMany({ where: { weddingId: a.weddingId, id: { in: giftIds } } });
      if (count > 0) await log(a, "gift.delete", `Eliminó ${count} ${count === 1 ? "regalo" : "regalos"}`);
      return json({ deleted: count });
    }
  );
}
