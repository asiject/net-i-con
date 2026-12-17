import { useEffect, useRef, useState } from 'react'
import type { SaveCommand, SaveResult, VaultSnapshot } from '../vault/contracts'
import { vaultService } from './vault-client'

export type CardIdentity =
  | { readonly kind: 'new' }
  | { readonly kind: 'existing'; readonly cardId: string }

export type SaveNotice =
  | (Extract<SaveResult, { status: 'needsChoice' }> & {
      readonly reloadFailed?: undefined
      readonly readOnly?: undefined
      readonly appliedOnly?: undefined
    })
  | (Extract<SaveResult, { status: 'conflict' }> & {
      readonly reloadFailed: boolean
      readonly readOnly?: undefined
      readonly appliedOnly?: undefined
    })
  | (Extract<SaveResult, { status: 'failed' }> & {
      readonly reloadFailed: boolean
      readonly readOnly: boolean
      readonly appliedOnly?: boolean
    })

type SavedStatus = 'saved' | 'reused'

export function useSaveCommand(
  onReload: () => Promise<VaultSnapshot | null>,
  onSaved: (
    cardId: string,
    snapshot: VaultSnapshot,
    status: SavedStatus,
  ) => void,
  readOnly = false,
): {
  notice: SaveNotice | null
  isSaving: boolean
  run: (snapshot: VaultSnapshot, command: SaveCommand) => void
} {
  const lock = useRef(false)
  const [notice, setNotice] = useState<SaveNotice | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    if (readOnly) return
    setNotice((current) => {
      if (!current || current.status !== 'failed' || !current.readOnly) {
        return current
      }
      if (current.appliedPaths.length === 0) return null
      return { ...current, readOnly: false, appliedOnly: true }
    })
  }, [readOnly])

  const run = (snapshot: VaultSnapshot, command: SaveCommand) => {
    if (lock.current) return
    lock.current = true
    setIsSaving(true)
    setNotice(null)
    void vaultService
      .save(snapshot, command)
      .then(async (result) => {
        switch (result.status) {
          case 'saved':
          case 'reused':
            onSaved(result.cardId, result.snapshot, result.status)
            return
          case 'needsChoice':
            setNotice(result)
            return
          case 'conflict': {
            const reloaded = await onReload()
            setNotice({
              status: 'conflict',
              folderId: result.folderId,
              reloadFailed: !reloaded,
            })
            return
          }
          case 'failed': {
            const reloaded = await onReload()
            setNotice({
              status: 'failed',
              reason: result.reason,
              appliedPaths: result.appliedPaths,
              reloadFailed: !reloaded,
              readOnly: reloaded?.readOnly === true,
            })
            return
          }
        }
      })
      .catch(() => {
        setNotice({
          status: 'failed',
          reason: 'io',
          appliedPaths: [],
          reloadFailed: false,
          readOnly: false,
        })
      })
      .finally(() => {
        lock.current = false
        setIsSaving(false)
      })
  }

  return { notice, isSaving, run }
}
