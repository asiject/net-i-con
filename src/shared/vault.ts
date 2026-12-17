export interface VaultFolder {
  readonly folderId: string
  readonly label: string
}

export interface VaultFile {
  readonly path: string
  readonly content: string
}

export class VaultWriteConflict extends Error {}

export interface VaultCardScan {
  readonly files: readonly VaultFile[]
  readonly unreadablePaths: readonly string[]
}

export interface VaultSource {
  pickFolder(): Promise<VaultFolder | null>
  restoreFolder?(): Promise<VaultFolder | null>
  readFiles(): Promise<readonly VaultFile[]>
  scanCardFiles?(): Promise<VaultCardScan>
  readPromptFiles?(): Promise<readonly VaultFile[]>
  /** An expected value of null requires the file to be absent. */
  writeFile(
    relativePath: string,
    content: string,
    expectedContent?: string | null,
  ): Promise<void>
  subscribeToChanges?(listener: () => void): () => void
}
