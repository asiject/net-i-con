import type { CalendarDate } from '../../domain/cards'
import { sectionText } from '../../domain/markdown'
import type { SelfCard } from '../../domain/cards'
import type { VaultSnapshot } from '../vault/contracts'
import { vaultService } from '../hooks/vault-client'
import { Button, Panel } from './ui'

const sections = ['가치', '지금 중요한 것', '반복 패턴', '결정 습관'] as const

export const SelfHome = ({
  snapshot,
  today,
  onReview,
  onOpen,
}: {
  snapshot: VaultSnapshot
  today: CalendarDate
  onReview: () => void
  onOpen: (cardId: string) => void
}) => {
  const overview = vaultService.getOverview(snapshot, today)
  const self = snapshot.cards.find(
    (card): card is SelfCard =>
      card.id === overview.selfId && card.kind === 'self',
  )

  if (!self) {
    return (
      <Panel>
        <h2 className="text-lg font-semibold">나</h2>
        <p className="mt-2 text-sm leading-6">
          나 카드가 없습니다. 다른 카드를 중심처럼 보여 주지 않습니다.
        </p>
        <Button
          className="mt-4"
          variant="primary"
          disabled={snapshot.readOnly === true}
          aria-describedby={snapshot.readOnly ? 'vault-readonly' : undefined}
          onClick={onReview}
        >
          나 카드 초안 검토
        </Button>
      </Panel>
    )
  }

  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{self.title}</h2>
        <Button
          variant="primary"
          disabled={snapshot.readOnly === true}
          aria-describedby={snapshot.readOnly ? 'vault-readonly' : undefined}
          onClick={onReview}
        >
          나 카드 검토
        </Button>
      </div>
      <p className="mt-1 text-sm text-stone-600">{self.path}</p>
      <dl className="mt-4 flex flex-col gap-4">
        {sections.map((name) => (
          <div key={name}>
            <dt className="text-sm font-medium">{name}</dt>
            <dd className="mt-1 whitespace-pre-wrap text-sm leading-6">
              {sectionText(self.body, name) ?? '없음'}
            </dd>
          </div>
        ))}
        <div>
          <dt className="text-sm font-medium">연결</dt>
          <dd className="mt-2">
            {self.links.length === 0 ? (
              <p className="text-sm">연결 해석이 없습니다.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {self.links.map((link) => {
                  const target = snapshot.cards.find(
                    (card) => card.id === link.to,
                  )
                  return (
                    <li key={`${link.type}:${link.to}`} className="text-sm">
                      {target ? (
                        <button
                          type="button"
                          className="underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-800"
                          onClick={() => onOpen(target.id)}
                        >
                          {target.title}
                        </button>
                      ) : (
                        <span>{link.to} · 없는 카드</span>
                      )}
                      <p className="mt-1 whitespace-pre-wrap leading-6">
                        {link.note}
                      </p>
                    </li>
                  )
                })}
              </ul>
            )}
          </dd>
        </div>
      </dl>
    </Panel>
  )
}
