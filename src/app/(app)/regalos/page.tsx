import { Gift as GiftIcon, Plus } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getActiveWeddingId } from "@/lib/wedding";
import { GiftCard } from "@/app/(app)/regalos/GiftCard";
import { GiftFormDialog } from "@/app/(app)/regalos/GiftFormDialog";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatMoney } from "@/lib/format";
import { summarizeGifts } from "@/lib/gifts";

export const dynamic = "force-dynamic";

function Total({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="font-heading text-xl font-semibold break-words text-foreground sm:text-2xl">{value}</p>
    </div>
  );
}

export default async function RegalosPage() {
  const weddingId = await getActiveWeddingId();
  const [wedding, gifts, accounts, guests, expenses] = await Promise.all([
    prisma.wedding.findUnique({ where: { id: weddingId } }),
    prisma.gift.findMany({ where: { weddingId }, orderBy: { createdAt: "desc" } }),
    prisma.account.findMany({ where: { weddingId }, orderBy: { name: "asc" } }),
    prisma.guest.findMany({ where: { weddingId }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true } }),
    prisma.expense.findMany({ where: { weddingId }, select: { id: true } }),
  ]);
  const payments = await prisma.expensePayment.findMany({ where: { expenseId: { in: expenses.map((e) => e.id) } } });

  const currency = wedding?.currency ?? "HNL";
  const summary = summarizeGifts(gifts, accounts, payments);
  const addButton = (
    <GiftFormDialog
      guests={guests}
      accounts={accounts}
      triggerRender={<Button />}
      triggerChildren={
        <>
          <Plus className="size-4" />
          Registrar regalo
        </>
      }
    />
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Regalos"
        description="Quién regaló qué y en qué cuenta quedó el dinero. Van aparte del presupuesto: no cambian sus totales."
        actions={addButton}
      />

      <Card>
        <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <Total label="Dinero recibido" value={formatMoney(summary.totalMoney, currency)} />
          <Total label="Sin cuenta" value={formatMoney(summary.unassigned, currency)} />
          <Total label="Regalos" value={`${summary.moneyCount} en dinero · ${summary.itemCount} en objetos`} />
        </CardContent>
      </Card>

      {summary.accounts.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="font-heading text-lg font-medium text-foreground">Por cuenta</h2>
            <p className="text-xs text-muted-foreground">
              La diferencia es lo recibido en regalos menos lo pagado en gastos; no es el saldo del banco.
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {summary.accounts.map((account) => (
              <Card key={account.id} size="sm">
                <CardContent>
                  <p className="font-medium break-words text-foreground">{account.name}</p>
                  <dl className="mt-2 space-y-1 text-sm">
                    {[
                      ["Recibido", account.received],
                      ["Pagado", account.paid],
                      ["Diferencia", account.difference],
                    ].map(([label, amount]) => (
                      <div key={label} className="flex justify-between gap-3">
                        <dt className="text-muted-foreground">{label}</dt>
                        <dd className="text-foreground tabular-nums">{formatMoney(Number(amount), currency)}</dd>
                      </div>
                    ))}
                  </dl>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="font-heading text-lg font-medium text-foreground">Regalos recibidos</h2>
        {gifts.length === 0 ? (
          <EmptyState
            icon={GiftIcon}
            title="Todavía no hay regalos"
            description="Registra cada transferencia, sobre u objeto que reciban, para saber qué llegó y a quién agradecer."
          />
        ) : (
          <div className="space-y-2">
            {gifts.map((gift) => (
              <GiftCard key={gift.id} gift={gift} guests={guests} accounts={accounts} currency={currency} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
