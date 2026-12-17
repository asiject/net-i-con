import { useState } from 'react'
import type { CalendarDate, OtherCardKind } from '../../domain/cards'
import type { VaultSnapshot } from '../vault/contracts'
import { useVaultSession } from '../hooks/use-vault-session'
import { BriefingView } from '../components/briefing-view'
import { CardDetail } from '../components/card-detail'
import { CardForm } from '../components/card-form'
import { CardList } from '../components/card-list'
import { ConnectForm } from '../components/connect-form'
import { DiagnosticsList } from '../components/diagnostics-list'
import { FolderGate } from '../components/folder-gate'
import { kindLabel, kindOrder } from '../components/format'
import { MonthCalendar } from '../components/month-calendar'
import { PlacementView } from '../components/placement-view'
import { PromptList } from '../components/prompt-list'
import { QueryView } from '../components/query-view'
import { SelfHome } from '../components/self-home'
import { SelfReview } from '../components/self-review'
import { Button, buttonClass, primaryClass } from '../components/ui'

type Screen =
  | { name: 'self' }
  | { name: 'list'; kind: OtherCardKind }
  | { name: 'detail'; cardId: string }
  | { name: 'placement' }
  | { name: 'query' }
  | { name: 'briefing'; personId: string }
  | { name: 'create' }
  | { name: 'edit'; cardId: string }
  | { name: 'connect'; fromId: string }
  | { name: 'self-review' }
  | { name: 'prompts' }
  | { name: 'calendar' }

const Workspace = ({
  snapshot,
  folderId,
  today,
  onReload,
  onSavedSnapshot,
}: {
  snapshot: VaultSnapshot
  folderId: string
  today: CalendarDate
  onReload: () => Promise<VaultSnapshot | null>
  onSavedSnapshot: (snapshot: VaultSnapshot) => void
}) => {
  const [screen, setScreen] = useState<Screen>({ name: 'self' })
  const [banner, setBanner] = useState<string | null>(null)

  const openScreen = (next: Screen) => {
    setBanner(null)
    setScreen(next)
  }

  const handleSaved = (
    cardId: string,
    next: VaultSnapshot,
    status: 'saved' | 'reused',
  ) => {
    onSavedSnapshot(next)
    setBanner(
      status === 'reused' ? '기존 카드를 사용했습니다.' : '저장했습니다.',
    )
    setScreen({ name: 'detail', cardId })
  }

  const saved = {
    onSaved: handleSaved,
    onReload,
  }

  const active = (() => {
    if (screen.name === 'self' || screen.name === 'self-review') return 'self'
    if (screen.name === 'list') return screen.kind
    if (screen.name === 'detail' || screen.name === 'edit') {
      return (
        snapshot.cards.find((card) => card.id === screen.cardId)?.kind ??
        screen.name
      )
    }
    if (screen.name === 'connect') {
      return (
        snapshot.cards.find((card) => card.id === screen.fromId)?.kind ??
        screen.name
      )
    }
    if (screen.name === 'briefing') return 'person'
    return screen.name
  })()

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="화면" className="flex flex-wrap gap-2">
        <button
          type="button"
          className={active === 'self' ? primaryClass : buttonClass}
          aria-current={active === 'self' ? 'page' : undefined}
          onClick={() => openScreen({ name: 'self' })}
        >
          나
        </button>
        {kindOrder.map((kind) => (
          <button
            key={kind}
            type="button"
            className={active === kind ? primaryClass : buttonClass}
            aria-current={active === kind ? 'page' : undefined}
            onClick={() => openScreen({ name: 'list', kind })}
          >
            {kindLabel[kind]}
          </button>
        ))}
        {(
          [
            ['placement', '배치'],
            ['query', '조회'],
            ['prompts', '프롬프트'],
            ['calendar', '달력'],
          ] as const
        ).map(([name, label]) => (
          <button
            key={name}
            type="button"
            className={active === name ? primaryClass : buttonClass}
            aria-current={active === name ? 'page' : undefined}
            onClick={() => openScreen({ name })}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          className={active === 'create' ? primaryClass : buttonClass}
          aria-current={active === 'create' ? 'page' : undefined}
          disabled={snapshot.readOnly === true}
          aria-describedby={snapshot.readOnly ? 'vault-readonly' : undefined}
          onClick={() => openScreen({ name: 'create' })}
        >
          카드 만들기
        </button>
      </nav>
      {screen.name === 'self' ? (
        <SelfHome
          snapshot={snapshot}
          today={today}
          onReview={() => openScreen({ name: 'self-review' })}
          onOpen={(cardId) => openScreen({ name: 'detail', cardId })}
        />
      ) : null}
      {screen.name === 'list' ? (
        <CardList
          snapshot={snapshot}
          today={today}
          kind={screen.kind}
          onOpen={(cardId) => openScreen({ name: 'detail', cardId })}
          onBriefing={(personId) => openScreen({ name: 'briefing', personId })}
        />
      ) : null}
      {screen.name === 'detail' ? (
        <CardDetail
          snapshot={snapshot}
          today={today}
          cardId={screen.cardId}
          banner={banner}
          onOpen={(cardId) => openScreen({ name: 'detail', cardId })}
          onEdit={(cardId) => openScreen({ name: 'edit', cardId })}
          onConnect={(cardId) =>
            openScreen({ name: 'connect', fromId: cardId })
          }
          onBriefing={(personId) => openScreen({ name: 'briefing', personId })}
          onReviewSelf={() => openScreen({ name: 'self-review' })}
        />
      ) : null}
      {screen.name === 'placement' ? (
        <PlacementView
          snapshot={snapshot}
          today={today}
          onOpen={(cardId) => openScreen({ name: 'detail', cardId })}
        />
      ) : null}
      {screen.name === 'query' ? (
        <QueryView
          snapshot={snapshot}
          today={today}
          onOpen={(cardId) => openScreen({ name: 'detail', cardId })}
          onBriefing={(personId) => openScreen({ name: 'briefing', personId })}
        />
      ) : null}
      {screen.name === 'briefing' ? (
        <BriefingView
          snapshot={snapshot}
          personId={screen.personId}
          onOpen={(cardId) => openScreen({ name: 'detail', cardId })}
        />
      ) : null}
      {screen.name === 'create' ? (
        <CardForm
          snapshot={snapshot}
          mode={{ type: 'create' }}
          onCancel={() => openScreen({ name: 'self' })}
          {...saved}
        />
      ) : null}
      {screen.name === 'edit' ? (
        <CardForm
          key={screen.cardId}
          snapshot={snapshot}
          mode={{ type: 'edit', cardId: screen.cardId }}
          onCancel={() => openScreen({ name: 'detail', cardId: screen.cardId })}
          {...saved}
        />
      ) : null}
      {screen.name === 'connect' ? (
        <ConnectForm
          snapshot={snapshot}
          fromId={screen.fromId}
          onCancel={() => openScreen({ name: 'detail', cardId: screen.fromId })}
          {...saved}
        />
      ) : null}
      {screen.name === 'self-review' ? (
        <SelfReview
          snapshot={snapshot}
          onCancel={() => openScreen({ name: 'self' })}
          {...saved}
        />
      ) : null}
      {screen.name === 'prompts' ? <PromptList folderId={folderId} /> : null}
      {screen.name === 'calendar' ? (
        <MonthCalendar
          snapshot={snapshot}
          today={today}
          onOpen={(cardId) => openScreen({ name: 'detail', cardId })}
        />
      ) : null}
      <DiagnosticsList
        diagnostics={snapshot.diagnostics}
        readOnly={snapshot.readOnly === true}
        unreadablePaths={snapshot.unreadablePaths}
      />
    </div>
  )
}

export const VaultApp = () => {
  const session = useVaultSession()

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900">
      <a
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-20 focus:bg-white focus:px-3 focus:py-2"
        href="#vault-main"
        onClick={(event) => {
          // 해시가 바뀌면 설치본의 볼트 호출이 거절된다.
          event.preventDefault()
          document.getElementById('vault-main')?.focus()
        }}
      >
        본문으로 이동
      </a>
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <h1 className="text-xl font-semibold">net-i-con</h1>
            <p className="text-sm text-stone-600">
              {session.snapshot?.label ?? '열린 폴더 없음'}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              variant="primary"
              disabled={session.isOpening || session.isRestoring}
              onClick={session.handleOpenFolder}
            >
              {session.isOpening ? '폴더를 여는 중' : '폴더 열기'}
            </Button>
            {session.folderId ? (
              <Button onClick={() => void session.reload()}>다시 읽기</Button>
            ) : null}
          </div>
        </div>
        {session.openError ? (
          <p
            role="alert"
            className="mx-auto max-w-6xl px-4 pb-3 text-sm text-red-800"
          >
            {session.openError}
          </p>
        ) : null}
        {session.readError ? (
          <p
            role="alert"
            className="mx-auto max-w-6xl px-4 pb-3 text-sm text-red-800"
          >
            {session.readError}
          </p>
        ) : null}
      </header>
      <main id="vault-main" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-6">
        {session.snapshot && session.folderId ? (
          <Workspace
            key={session.folderId}
            snapshot={session.snapshot}
            folderId={session.folderId}
            today={session.today}
            onReload={session.reload}
            onSavedSnapshot={session.replaceSnapshot}
          />
        ) : session.isReading ? (
          <p role="status">볼트를 읽는 중</p>
        ) : session.folderId ? (
          <div className="flex flex-col items-start gap-3">
            <p role="alert">볼트를 읽지 못했습니다.</p>
            <Button onClick={() => void session.reload()}>다시 읽기</Button>
          </div>
        ) : (
          <FolderGate
            isDesktop={session.isDesktop}
            isRestoring={session.isRestoring}
            isOpening={session.isOpening}
            onOpen={session.handleOpenFolder}
          />
        )}
      </main>
    </div>
  )
}
