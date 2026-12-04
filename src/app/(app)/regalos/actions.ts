"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getEditableWeddingId } from "@/lib/wedding";
import { audit } from "@/lib/audit";
import { resolveGift } from "@/lib/giftsServer";

const NONE = "none";

function giftInput(formData: FormData) {
  const text = (key: string) => String(formData.get(key) ?? "");
  return {
    guestId: text("guestId") === NONE ? null : text("guestId"),
    giverName: text("giverName"),
    kind: text("kind"),
    amount: Number(formData.get("amount") ?? 0),
    accountId: text("accountId"),
    description: text("description"),
    date: text("date"),
    notes: text("notes"),
  };
}

function refresh() {
  revalidatePath("/regalos");
  revalidatePath("/configuracion");
}

export async function createGift(formData: FormData): Promise<{ error: string } | void> {
  const weddingId = await getEditableWeddingId();
  const result = await resolveGift(weddingId, giftInput(formData));
  if (!result.ok) return { error: result.error };
  const gift = await prisma.gift.create({ data: { weddingId, ...result.data } });
  await audit("gift.create", `Registró un regalo de ${gift.giverName}`, { weddingId, targetId: gift.id });
  refresh();
}

export async function updateGift(id: string, formData: FormData): Promise<{ error: string } | void> {
  const weddingId = await getEditableWeddingId();
  const result = await resolveGift(weddingId, giftInput(formData));
  if (!result.ok) return { error: result.error };
  const gift = await prisma.gift.update({ where: { id, weddingId }, data: result.data });
  await audit("gift.update", `Editó el regalo de ${gift.giverName}`, { weddingId, targetId: id });
  refresh();
}

export async function deleteGift(id: string) {
  const weddingId = await getEditableWeddingId();
  const gift = await prisma.gift.delete({ where: { id, weddingId } });
  await audit("gift.delete", `Eliminó el regalo de ${gift.giverName}`, { weddingId, targetId: id });
  refresh();
}
