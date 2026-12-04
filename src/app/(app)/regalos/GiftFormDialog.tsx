"use client";

import { useState, useTransition, type ReactElement, type ReactNode } from "react";
import { toast } from "sonner";
import { createGift, updateGift } from "@/app/(app)/regalos/actions";
import { CatalogCombobox } from "@/components/CatalogCombobox";
import { useWeddingAccess } from "@/components/WeddingAccess";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { Account, Gift } from "@/generated/prisma";
import { todayStrWeddingTz } from "@/lib/dates";
import { toDateOnlyValue } from "@/lib/format";
import { GIFT_KINDS, GIFT_NAME_MAX, GIFT_TEXT_MAX, giftKindLabel } from "@/lib/gifts";

const NONE = "none";

export type GuestOption = { id: string; fullName: string };

export function GiftFormDialog({
  gift,
  guests,
  accounts,
  triggerRender,
  triggerChildren,
}: {
  gift?: Gift;
  guests: GuestOption[];
  accounts: Account[];
  triggerRender: ReactElement;
  triggerChildren: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [kind, setKind] = useState(gift?.kind ?? "transfer");
  const { canEdit } = useWeddingAccess();

  // Los roles de solo lectura no ven controles de edición (el servidor también lo impide).
  if (!canEdit) return null;

  // Un invitado o una cuenta eliminados ya no están en las opciones: el campo queda vacío.
  const guest = guests.find((g) => g.id === gift?.guestId);
  const accountId = accounts.find((a) => a.id === gift?.accountId)?.id ?? NONE;
  const isItem = kind === "item";

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setKind(gift?.kind ?? "transfer");
      }}
    >
      <DialogTrigger render={triggerRender}>{triggerChildren}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{gift ? "Editar regalo" : "Registrar regalo"}</DialogTitle>
        </DialogHeader>
        <form
          id="gift-form"
          // onSubmit en vez de action: si la validación falla, no se borra lo escrito.
          onSubmit={(event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);
            startTransition(async () => {
              try {
                const result = gift ? await updateGift(gift.id, formData) : await createGift(formData);
                if (result?.error) {
                  toast.error(result.error);
                  return;
                }
                setOpen(false);
                toast.success(gift ? "Regalo actualizado" : "Regalo registrado");
              } catch {
                toast.error("No se pudo guardar el cambio. Revisa los datos e inténtalo de nuevo.");
              }
            });
          }}
          className="space-y-3"
        >
          <div>
            <Label htmlFor="guestId">Invitado que regala</Label>
            <Combobox
              id="guestId"
              name="guestId"
              options={guests.map((g) => ({ value: g.id, label: g.fullName }))}
              defaultValue={guest?.id ?? NONE}
              emptyOption={{ value: NONE, label: "No está en la lista" }}
              searchPlaceholder="Buscar invitado"
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="giverName">Nombre (si no está en la lista o es distinto)</Label>
            <Input
              id="giverName"
              name="giverName"
              maxLength={GIFT_NAME_MAX}
              defaultValue={gift && gift.giverName !== guest?.fullName ? gift.giverName : ""}
              placeholder="Ej. Familia Pérez"
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="kind">Tipo de regalo</Label>
            <Select name="kind" value={kind} onValueChange={(v) => v && setKind(v)}>
              <SelectTrigger id="kind" className="mt-1 w-full">
                <SelectValue>{(value: string) => giftKindLabel(value)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {GIFT_KINDS.map((k) => (
                  <SelectItem key={k.value} value={k.value}>
                    {k.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {isItem ? (
            <div>
              <Label htmlFor="description">¿Qué regalaron?</Label>
              <Input
                id="description"
                name="description"
                maxLength={GIFT_TEXT_MAX}
                defaultValue={gift?.description}
                placeholder="Ej. Juego de ollas"
                className="mt-1"
              />
            </div>
          ) : (
            <>
              <div>
                <Label htmlFor="amount">Monto</Label>
                <Input
                  id="amount"
                  name="amount"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min={0}
                  defaultValue={gift?.amount || ""}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="accountId">Cuenta donde quedó</Label>
                <CatalogCombobox
                  id="accountId"
                  kind="account"
                  valueBy="id"
                  name="accountId"
                  options={accounts.map((a) => ({ value: a.id, label: a.name }))}
                  defaultValue={accountId}
                  emptyOption={{ value: NONE, label: "Sin especificar" }}
                  className="mt-1"
                />
              </div>
            </>
          )}
          <div>
            <Label htmlFor="date">Fecha en que se recibió</Label>
            <DatePicker name="date" defaultValue={gift ? toDateOnlyValue(gift.date) : todayStrWeddingTz()} className="mt-1" />
          </div>
          <div>
            <Label htmlFor="notes">Notas</Label>
            <Textarea id="notes" name="notes" maxLength={GIFT_TEXT_MAX} defaultValue={gift?.notes} rows={2} className="mt-1" />
          </div>
        </form>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button type="submit" form="gift-form" disabled={isPending}>
            {isPending ? "Guardando..." : gift ? "Guardar cambios" : "Registrar regalo"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
