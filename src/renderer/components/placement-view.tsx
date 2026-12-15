import type { CalendarDate } from '../../domain/cards'
import type { VaultSnapshot } from '../vault/contracts'
import { vaultService } from '../hooks/vault-client'
import { Panel } from './ui'

type Point = { x: number; y: number }

export const PlacementView = ({
  snapshot,
  today,
  onOpen,
}: {
  snapshot: VaultSnapshot
  today: CalendarDate
  onOpen: (cardId: string) => void
}) => {
  const overview = vaultService.getOverview(snapshot, today)
  const self = snapshot.cards.find((card) => card.id === overview.selfId)

  if (!self) {
    return (
      <Panel>
        <h2 className="text-lg font-semibold">배치</h2>
        <p className="mt-2 text-sm leading-6">
          나 카드가 없습니다. 다른 카드를 중심에 두지 않습니다.
        </p>
      </Panel>
    )
  }

  // 좌표는 조회 순서만 펼친 값이다. 파일에는 저장하지 않는다.
  const points = new Map<string, Point>([[self.id, { x: 50, y: 46 }]])
  overview.placement.forEach((item, index) => {
    const ring = Math.floor(index / 8)
    const slot = index % 8
    const count = Math.min(8, overview.placement.length - ring * 8)
    const angle = (Math.PI * 2 * slot) / count - Math.PI / 2
    const radius = 16 + ring * 13
    points.set(item.cardId, {
      x: 50 + Math.cos(angle) * radius,
      y: 46 + Math.sin(angle) * radius,
    })
  })

  const seen = new Set<string>()
  const lines = overview.edges.flatMap((edge) => {
    const key = [edge.from, edge.to].sort().join('\0')
    if (seen.has(key) || edge.from === edge.to) return []
    seen.add(key)
    const from = points.get(edge.from)
    const to = points.get(edge.to)
    if (!from || !to) return []
    return [{ key, from, to }]
  })

  return (
    <Panel>
      <h2 className="text-lg font-semibold">배치</h2>
      <p className="mt-1 text-sm text-stone-600">
        나는 중심입니다. 1번에 가까울수록 조회 시점 가중치가 큽니다. 선은 기록된
        연결만 한 번씩 그립니다.
      </p>
      {overview.placement.length === 0 ? (
        <p className="mt-4 text-sm">배치할 다른 카드가 없습니다.</p>
      ) : null}
      <div className="relative mt-4 h-[36rem]" aria-label="가중치 배치">
        <svg
          className="absolute inset-0 h-full w-full text-stone-400"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {lines.map((line) => (
            <line
              key={line.key}
              x1={line.from.x}
              y1={line.from.y}
              x2={line.to.x}
              y2={line.to.y}
              stroke="currentColor"
              strokeWidth="0.35"
            />
          ))}
        </svg>
        {[...points].map(([id, point]) => {
          const card = snapshot.cards.find((item) => item.id === id)
          if (!card) return null
          const near = overview.placement.findIndex(
            (item) => item.cardId === id,
          )
          return (
            <button
              key={id}
              type="button"
              className={`absolute z-10 max-w-32 -translate-x-1/2 -translate-y-1/2 truncate rounded-full border px-3 py-1 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-800 ${
                card.kind === 'self'
                  ? 'border-stone-900 bg-stone-900 text-stone-50'
                  : 'border-stone-300 bg-white text-stone-900'
              }`}
              style={{ left: `${point.x}%`, top: `${point.y}%` }}
              onClick={() => onOpen(id)}
            >
              {near >= 0 ? `${near + 1}. ` : ''}
              {card.title}
            </button>
          )
        })}
      </div>
    </Panel>
  )
}
