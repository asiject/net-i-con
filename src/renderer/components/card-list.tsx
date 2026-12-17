import type { CalendarDate, OtherCardKind } from '../../domain/cards'
import type { VaultSnapshot } from '../vault/contracts'
import { vaultService } from '../hooks/vault-client'
import { kindLabel } from './format'
import { Button, Panel } from './ui'

export const CardList = ({
  snapshot,
  today,
  kind,
  onOpen,
  onBriefing,
}: {
  snapshot: VaultSnapshot
  today: CalendarDate
  kind: OtherCardKind
  onOpen: (cardId: string) => void
  onBriefing: (personId: string) => void
}) => {
  const overview = vaultService.getOverview(snapshot, today)
  const ids = overview.cardIdsByKind[kind]

  return (
    <Panel>
      <h2 className="text-lg font-semibold">{kindLabel[kind]}</h2>
      <p className="mt-1 text-sm text-stone-600">
        기본 순서는 조회 시점 가중치입니다.
      </p>
      {ids.length === 0 ? (
        <p className="mt-4 text-sm">이 종류의 카드가 없습니다.</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-2">
          {ids.map((id) => {
            const card = snapshot.cards.find((item) => item.id === id)
            if (!card) return null
            return (
              <li key={id} className="flex flex-wrap items-center gap-2">
                <Button onClick={() => onOpen(id)}>{card.title}</Button>
                <span className="text-sm text-stone-600">
                  {card.updated ?? '수정일 없음'}
                </span>
                {kind === 'person' ? (
                  <Button onClick={() => onBriefing(id)}>브리핑 보기</Button>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}
