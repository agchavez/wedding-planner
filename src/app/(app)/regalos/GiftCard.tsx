"use client";

import { Banknote, Gift as GiftIcon, Landmark, Pencil, Trash2 } from "lucide-react";
import { deleteGift } from "@/app/(app)/regalos/actions";
import { GiftFormDialog, type GuestOption } from "@/app/(app)/regalos/GiftFormDialog";
import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { Account, Gift } from "@/generated/prisma";
import { formatCalendarDate, formatMoney } from "@/lib/format";
import { giftKindLabel } from "@/lib/gifts";

const ICONS: Record<string, typeof GiftIcon> = { transfer: Landmark, envelope: Banknote, item: GiftIcon };

export function GiftCard({ gift, guests, accounts, currency }: { gift: Gift; guests: GuestOption[]; accounts: Account[]; currency: string }) {
  const Icon = ICONS[gift.kind] ?? GiftIcon;
  const isItem = gift.kind === "item";
  const account = accounts.find((a) => a.id === gift.accountId)?.name ?? "Sin cuenta";

  return (
    <Card size="sm">
      <CardContent className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
            <Icon className="size-4" />
          </div>
          <div className="min-w-0">
            <p className="font-medium break-words text-foreground">{gift.giverName}</p>
            <p className="text-sm text-foreground">{isItem ? gift.description : formatMoney(gift.amount, currency)}</p>
            <p className="text-xs break-words text-muted-foreground">
              {giftKindLabel(gift.kind)}
              {!isItem && ` · ${account}`}
              {gift.date && ` · ${formatCalendarDate(gift.date)}`}
              {gift.notes && ` · ${gift.notes}`}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <GiftFormDialog
            gift={gift}
            guests={guests}
            accounts={accounts}
            triggerRender={<Button variant="outline" size="icon-sm" />}
            triggerChildren={
              <>
                <Pencil className="size-3.5" />
                <span className="sr-only">Editar</span>
              </>
            }
          />
          <ConfirmDeleteDialog
            triggerRender={<Button variant="outline" size="icon-sm" />}
            triggerChildren={
              <>
                <Trash2 className="size-3.5 text-destructive" />
                <span className="sr-only">Eliminar</span>
              </>
            }
            title={`¿Eliminar el regalo de ${gift.giverName}?`}
            description="Esta acción no se puede deshacer."
            onConfirm={() => deleteGift(gift.id)}
            successMessage="Regalo eliminado"
          />
        </div>
      </CardContent>
    </Card>
  );
}
