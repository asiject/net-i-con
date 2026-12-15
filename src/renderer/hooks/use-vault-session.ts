import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import type { CalendarDate } from '../../domain/cards'
import { localDate } from '../../domain/dates'
import type { VaultSnapshot } from '../vault/contracts'
import { describeOpenError } from '../components/format'
import { isDesktopVault, vaultQueryKey, vaultService } from './vault-client'

export type VaultSession = {
  isDesktop: boolean
  folderId: string | null
  snapshot: VaultSnapshot | null
  isReading: boolean
  isRestoring: boolean
  isOpening: boolean
  openError: string | null
  readError: string | null
  today: CalendarDate
  handleOpenFolder: () => void
  reload: () => Promise<VaultSnapshot | null>
  replaceSnapshot: (snapshot: VaultSnapshot) => void
}

export function useVaultSession(): VaultSession {
  const queryClient = useQueryClient()
  const [folderId, setFolderId] = useState<string | null>(null)
  const [isRestoring, setIsRestoring] = useState(isDesktopVault)
  const [isOpening, setIsOpening] = useState(false)
  const [openError, setOpenError] = useState<string | null>(null)
  const [readError, setReadError] = useState<string | null>(null)
  const opening = useRef(false)

  const vaultQuery = useQuery({
    queryKey: ['vault', folderId],
    enabled: folderId !== null,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    queryFn: () => {
      if (!folderId) throw new Error('폴더가 열려 있지 않습니다.')
      return vaultService.readVault(folderId)
    },
  })

  const adopt = (snapshot: VaultSnapshot) => {
    queryClient.setQueryData(vaultQueryKey(snapshot.folderId), snapshot)
    setFolderId(snapshot.folderId)
    setOpenError(null)
    setReadError(null)
  }

  useEffect(() => {
    if (!isDesktopVault) return
    let active = true
    void vaultService
      .restoreVault()
      .then(
        (snapshot) => {
          if (!active || !snapshot) return
          adopt(snapshot)
        },
        (error: unknown) => {
          if (!active) return
          setOpenError(describeOpenError(error))
        },
      )
      .finally(() => {
        if (active) setIsRestoring(false)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!folderId || !vaultService.subscribeToChanges) return
    const unsubscribe = vaultService.subscribeToChanges(() => {
      void queryClient
        .fetchQuery({
          queryKey: vaultQueryKey(folderId),
          queryFn: () => vaultService.readVault(folderId),
        })
        .then(() => {
          setReadError(null)
          return queryClient.invalidateQueries({
            queryKey: ['vault', folderId, 'prompts'],
          })
        })
        .catch(() => {
          setReadError('바뀐 파일을 다시 읽지 못했습니다.')
        })
    })
    return () => {
      unsubscribe()
    }
  }, [folderId, queryClient])

  const handleOpenFolder = () => {
    if (opening.current) return
    opening.current = true
    // 브라우저 폴더 창은 이 클릭의 사용자 활성화가 유지되는 동안 바로 연다.
    const pending = vaultService.openVault()
    setIsOpening(true)
    setOpenError(null)
    void pending
      .then((snapshot) => {
        if (!snapshot) return
        adopt(snapshot)
      })
      .catch((error: unknown) => {
        setOpenError(describeOpenError(error))
      })
      .finally(() => {
        opening.current = false
        setIsOpening(false)
      })
  }

  const reload = async (): Promise<VaultSnapshot | null> => {
    if (!folderId) return null
    try {
      const snapshot = await vaultService.readVault(folderId)
      adopt(snapshot)
      return snapshot
    } catch {
      setReadError('볼트를 다시 읽지 못했습니다.')
      return null
    }
  }

  return {
    isDesktop: isDesktopVault,
    folderId,
    snapshot: vaultQuery.data ?? null,
    isReading: folderId !== null && vaultQuery.isPending,
    isRestoring,
    isOpening,
    openError,
    readError,
    today: localDate(),
    handleOpenFolder,
    reload,
    replaceSnapshot: adopt,
  }
}
