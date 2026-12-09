import { Chip, Panel } from '../../components/ui'

export function RefundPage() {
  return (
    <article className="mx-auto max-w-3xl space-y-8 py-4 text-[var(--ink)]">
      <header className="space-y-3 border-b border-[var(--line)] pb-6">
        <Chip>Billing and Refunds</Chip>
        <h1 className="font-display text-4xl font-semibold text-[var(--ink)]">
          No payments on this project
        </h1>
      </header>

      <Panel surface="raised" className="space-y-3 p-6">
        <p className="text-base leading-relaxed text-[var(--ink)]">
          SignSetu is free and open-source software. There are no paid tiers, subscriptions, checkout flows, in-app purchases, or payment processors on this project.
        </p>
        <p className="text-sm leading-relaxed text-[var(--ink-2)]">
          Because no money is collected through this application, there are no charges to refund or cancel.
        </p>
      </Panel>
    </article>
  )
}
