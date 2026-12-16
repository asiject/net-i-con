import type { CardDiagnostic } from '../../domain/card-files'
import type { CardKind } from '../../domain/cards'

export const missingRecord = '기록 없음'
export const noOpenFollowUps = '열린 후속 없음'

export const kindLabel: Record<CardKind, string> = {
  self: '나',
  person: '사람',
  place: '장소',
  time: '시간',
  event: '사건',
  idea: '아이디어',
}

export const linkLabel: Record<string, string> = {
  self_person: '나 → 사람',
  self_place: '나 → 장소',
  self_time: '나 → 시간',
  self_event: '나 → 사건',
  self_idea: '나 → 아이디어',
  time_event: '시간 → 사건',
  event_person: '사건 → 사람',
  event_place: '사건 → 장소',
  idea_person: '아이디어 → 사람',
  idea_place: '아이디어 → 장소',
  idea_time: '아이디어 → 시간',
  idea_event: '아이디어 → 사건',
  idea_idea: '아이디어 → 아이디어',
  related: '관련',
}

export const kindOrder = ['person', 'place', 'time', 'event', 'idea'] as const

export const readOnlySaveMessage =
  '읽기 전용이라 저장할 수 없습니다. 입력은 그대로 둡니다.'

export function diagnosticText(item: CardDiagnostic): string {
  if (item.readFailure) return `${item.path}: 이 경로를 읽을 수 없습니다.`
  switch (item.code) {
    case 'invalid-card':
      return `${item.path}: 카드 형식이 올바르지 않습니다.`
    case 'wrong-kind-folder':
      return `${item.path}: 카드 종류와 폴더가 다릅니다.`
    case 'duplicate-id':
      return `${item.path}: ID ${item.cardId ?? ''}가 중복됩니다.`
    case 'broken-link':
      return `${item.path}: ${item.cardId ?? '카드'}에서 ${item.targetId ?? '대상'}으로 가는 연결이 끊겼습니다.`
  }
}

export function failureText(
  reason: 'validation' | 'permission' | 'io',
): string {
  if (reason === 'validation') {
    return '입력값이 저장 규칙에 맞지 않습니다. 새 후속은 - [ ] 또는 - [x]로 시작하고, 섹션 안에는 ## 제목을 넣지 마세요.'
  }
  if (reason === 'permission') return '이 폴더에 쓸 권한이 없습니다.'
  return '파일을 쓰는 중 오류가 났습니다.'
}

export function describeOpenError(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotSupportedError') {
      return '이 환경에서는 폴더를 열 수 없습니다.'
    }
    if (error.name === 'InvalidStateError') {
      return '다른 볼트 작업이 끝난 뒤 다시 열어 주세요.'
    }
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') {
      return '폴더 권한이 없습니다. 다시 선택해 주세요.'
    }
  }
  return '폴더를 열지 못했습니다.'
}

export function splitList(value: string): string[] {
  return value
    .split(/[,、]/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
}
