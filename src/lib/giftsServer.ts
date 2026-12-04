import "server-only";
import { prisma } from "@/lib/prisma";
import { parseGift, type GiftData, type GiftInput } from "@/lib/gifts";

/**
 * Valida un regalo contra la boda: el invitado y la cuenta tienen que ser suyos. Lo comparten
 * las server actions y el servidor MCP.
 */
export async function resolveGift(weddingId: string, input: GiftInput): Promise<{ ok: true; data: GiftData } | { ok: false; error: string }> {
  const guest = input.guestId ? await prisma.guest.findFirst({ where: { id: input.guestId, weddingId }, select: { fullName: true } }) : null;
  const result = parseGift(input, guest?.fullName);
  if (!result.ok || !result.data.accountId) return result;
  const account = await prisma.account.findFirst({ where: { id: result.data.accountId, weddingId }, select: { id: true } });
  return account ? result : { ok: false, error: "Esa cuenta ya no existe." };
}
