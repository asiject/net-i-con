import type { VaultSnapshot } from '../vault/contracts'
import { vaultService } from '../hooks/vault-client'
import { missingRecord, noOpenFollowUps } from './format'
import { Button, Panel } from './ui'

export const BriefingView = ({
  snapshot,
  personId,
  onOpen,
}: {
  snapshot: VaultSnapshot
  personId: string
  onOpen: (cardId: string) => void
}) => {
  const person = snapshot.cards.find(
    (card) => card.id === personId && card.kind === 'person',
  )
  if (!person) {
    return (
      <Panel>
        <h2 className="text-lg font-semibold">브리핑</h2>
        <p className="mt-2 text-sm">사람 카드를 찾지 못했습니다.</p>
      </Panel>
    )
  }

  const briefing = vaultService.getBriefing(snapshot, personId)
  return (
    <Panel>
      <h2 className="text-lg font-semibold">{person.title} 브리핑</h2>
      <p className="mt-1 text-sm text-stone-600">
        카드 파일을 읽기만 합니다. 프롬프트 파일이 없어도 이 화면은 동작합니다.
      </p>
      <section className="mt-4">
        <h3 className="text-sm font-medium">한 줄 해석</h3>
        <p className="mt-1 whitespace-pre-wrap text-sm leading-6">
          {briefing.selfNote ?? missingRecord}
        </p>
      </section>
      <section className="mt-4">
        <h3 className="text-sm font-medium">최근 사건</h3>
        {briefing.events.length === 0 ? (
          <p className="mt-1 text-sm">{missingRecord}</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-3">
            {briefing.events.map((event) => (
              <li key={event.eventId} className="rounded-md bg-stone-50 p-3">
                <Button onClick={() => onOpen(event.eventId)}>
                  {event.title}
                </Button>
                <p className="mt-2 text-sm leading-6">
                  요약: {event.summary ?? missingRecord}
                </p>
                {event.openFollowUps.length > 0 ? (
                  <ul className="mt-2 list-disc pl-5 text-sm leading-6">
                    {event.openFollowUps.map((item, index) => (
                      <li key={`${event.eventId}:${index}`}>{item}</li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="mt-4">
        <h3 className="text-sm font-medium">후속</h3>
        <p className="mt-1 text-sm">
          {briefing.followUpStatus === 'allCompleted'
            ? noOpenFollowUps
            : briefing.followUpStatus === 'missing'
              ? missingRecord
              : '열린 후속은 위 사건에 표시했습니다.'}
        </p>
      </section>
    </Panel>
  )
}
