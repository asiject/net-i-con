import type { CalendarDate, CardEdge } from '../../domain/cards'
import { sectionText } from '../../domain/markdown'
import type { VaultSnapshot } from '../vault/contracts'
import { vaultService } from '../hooks/vault-client'
import { kindLabel, linkLabel } from './format'
import { Button, Panel } from './ui'

const sectionNames = {
  self: ['가치', '지금 중요한 것', '반복 패턴', '결정 습관', '연결'],
  person: ['한 줄', '특징', '이력'],
  place: ['한 줄', '메모'],
  time: ['한 줄'],
  event: ['원문', '요약', '후속'],
  idea: ['한 줄', '구체화', '고도화', '원문'],
} as const

function LinkList({
  title,
  edges,
  direction,
  snapshot,
  onOpen,
}: {
  title: string
  edges: readonly CardEdge[]
  direction: 'incoming' | 'outgoing'
  snapshot: VaultSnapshot
  onOpen: (cardId: string) => void
}) {
  return (
    <div>
      <h3 className="text-sm font-medium">{title}</h3>
      {edges.length === 0 ? (
        <p className="mt-1 text-sm text-stone-600">연결이 없습니다.</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2">
          {edges.map((edge) => {
            const otherId = direction === 'incoming' ? edge.from : edge.to
            const other = snapshot.cards.find((card) => card.id === otherId)
            const label = `${linkLabel[edge.type] ?? edge.type}`
            return (
              <li key={`${edge.from}:${edge.type}:${edge.to}`}>
                {other ? (
                  <Button onClick={() => onOpen(other.id)}>
                    {other.title} · {label}
                  </Button>
                ) : (
                  <span className="text-sm">
                    {otherId} · 없는 카드 · {label}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export const CardDetail = ({
  snapshot,
  today,
  cardId,
  banner,
  onOpen,
  onEdit,
  onConnect,
  onBriefing,
  onReviewSelf,
}: {
  snapshot: VaultSnapshot
  today: CalendarDate
  cardId: string
  banner: string | null
  onOpen: (cardId: string) => void
  onEdit: (cardId: string) => void
  onConnect: (cardId: string) => void
  onBriefing: (personId: string) => void
  onReviewSelf: () => void
}) => {
  const detail = vaultService.getCardDetail(snapshot, cardId)
  if (!detail) {
    return (
      <Panel>
        <h2 className="text-lg font-semibold">카드</h2>
        <p className="mt-2 text-sm">카드를 찾을 수 없습니다.</p>
      </Panel>
    )
  }

  const { card } = detail
  const weight = vaultService
    .getOverview(snapshot, today)
    .placement.find((item) => item.cardId === card.id)?.weight

  return (
    <Panel>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{card.title}</h2>
          <p className="mt-1 text-sm text-stone-600">
            {kindLabel[card.kind]} · {card.path}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {card.kind === 'self' ? (
            <Button
              variant="primary"
              disabled={snapshot.readOnly === true}
              aria-describedby={
                snapshot.readOnly ? 'vault-readonly' : undefined
              }
              onClick={onReviewSelf}
            >
              나 카드 검토
            </Button>
          ) : (
            <Button
              variant="primary"
              disabled={snapshot.readOnly === true}
              aria-describedby={
                snapshot.readOnly ? 'vault-readonly' : undefined
              }
              onClick={() => onEdit(card.id)}
            >
              고치기
            </Button>
          )}
          <Button
            disabled={snapshot.readOnly === true}
            aria-describedby={snapshot.readOnly ? 'vault-readonly' : undefined}
            onClick={() => onConnect(card.id)}
          >
            연결
          </Button>
          {card.kind === 'person' ? (
            <Button onClick={() => onBriefing(card.id)}>브리핑 보기</Button>
          ) : null}
        </div>
      </div>
      {banner ? (
        <p
          role="status"
          className="mt-3 rounded-md bg-stone-100 px-3 py-2 text-sm"
        >
          {banner}
        </p>
      ) : null}
      <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="font-medium">수정일</dt>
          <dd>{card.updated ?? '수정일 없음'}</dd>
        </div>
        {weight !== undefined ? (
          <div>
            <dt className="font-medium">조회 시점 가중치</dt>
            <dd>{weight}</dd>
          </div>
        ) : null}
        {card.kind === 'person' ? (
          <>
            <div>
              <dt className="font-medium">별칭</dt>
              <dd>
                {card.aliases.length > 0 ? card.aliases.join(', ') : '없음'}
              </dd>
            </div>
            <div>
              <dt className="font-medium">관계</dt>
              <dd>{card.relationship || '없음'}</dd>
            </div>
          </>
        ) : null}
        {card.kind === 'time' ? (
          <div>
            <dt className="font-medium">기간</dt>
            <dd>
              {card.start} ~ {card.end}
            </dd>
          </div>
        ) : null}
        {card.tags.length > 0 ? (
          <div>
            <dt className="font-medium">태그</dt>
            <dd>{card.tags.join(', ')}</dd>
          </div>
        ) : null}
      </dl>
      <div className="mt-4 flex flex-col gap-3">
        {sectionNames[card.kind].map((name) => (
          <section key={name}>
            <h3 className="text-sm font-medium">{name}</h3>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-6">
              {sectionText(card.body, name) ?? '없음'}
            </p>
          </section>
        ))}
      </div>
      <div className="mt-4 flex flex-col gap-4">
        <LinkList
          title="나가는 링크"
          edges={detail.outgoing}
          direction="outgoing"
          snapshot={snapshot}
          onOpen={onOpen}
        />
        <LinkList
          title="들어오는 링크"
          edges={detail.incoming}
          direction="incoming"
          snapshot={snapshot}
          onOpen={onOpen}
        />
      </div>
      <section className="mt-4">
        <h3 className="text-sm font-medium">원래 기록</h3>
        <pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded-md bg-stone-50 p-3 text-sm leading-6">
          {card.body.trim() || '본문이 없습니다.'}
        </pre>
      </section>
    </Panel>
  )
}
