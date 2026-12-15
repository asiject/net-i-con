import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { vaultService } from '../hooks/vault-client'
import { copyText } from './copy-text'
import { Button, Panel, textAreaClass } from './ui'

export const PromptList = ({ folderId }: { folderId: string }) => {
  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>(
    'idle',
  )
  const prompts = useQuery({
    queryKey: ['vault', folderId, 'prompts'],
    queryFn: () => {
      if (!vaultService.readPrompts) {
        throw new Error('프롬프트 목록을 읽을 수 없습니다.')
      }
      return vaultService.readPrompts(folderId)
    },
  })

  const selected =
    prompts.data?.find((prompt) => prompt.path === selectedPath) ?? null

  const handleCopy = () => {
    if (!selected) return
    void copyText(selected.body).then((copied) => {
      setCopyState(copied ? 'copied' : 'failed')
    })
  }

  return (
    <Panel>
      <h2 className="text-lg font-semibold">프롬프트</h2>
      <p className="mt-1 text-sm leading-6 text-stone-600">
        고른 본문을 외부 도구에 붙여 넣을 수 있습니다. 프롬프트가 없어도 카드와
        브리핑은 동작합니다.
      </p>
      {prompts.isPending ? (
        <p className="mt-4 text-sm">프롬프트를 읽는 중</p>
      ) : null}
      {prompts.isError ? (
        <p role="alert" className="mt-4 text-sm text-red-800">
          프롬프트 목록을 읽지 못했습니다. 카드와 브리핑은 계속 사용할 수
          있습니다.
        </p>
      ) : null}
      {prompts.data && prompts.data.length === 0 ? (
        <p className="mt-4 text-sm">프롬프트 파일이 없습니다.</p>
      ) : null}
      {prompts.data && prompts.data.length > 0 ? (
        <div className="mt-4 flex flex-col gap-4">
          <ul className="flex flex-col gap-2">
            {prompts.data.map((prompt) => (
              <li key={prompt.path}>
                <Button
                  variant={prompt.path === selectedPath ? 'primary' : 'default'}
                  aria-pressed={prompt.path === selectedPath}
                  onClick={() => {
                    setSelectedPath(prompt.path)
                    setCopyState('idle')
                  }}
                >
                  {prompt.title}
                </Button>
              </li>
            ))}
          </ul>
          {selected ? (
            <div className="flex flex-col gap-2">
              <label htmlFor="prompt-body" className="text-sm font-medium">
                {selected.title} 본문
              </label>
              <textarea
                id="prompt-body"
                className={textAreaClass}
                readOnly
                value={selected.body}
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="primary" onClick={handleCopy}>
                  본문 복사
                </Button>
                <p role="status" className="text-sm">
                  {copyState === 'copied' ? '본문을 복사했습니다.' : null}
                  {copyState === 'failed'
                    ? '복사하지 못했습니다. 위 본문을 직접 선택해 주세요.'
                    : null}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-stone-600">
              복사할 프롬프트를 선택하세요.
            </p>
          )}
        </div>
      ) : null}
    </Panel>
  )
}
