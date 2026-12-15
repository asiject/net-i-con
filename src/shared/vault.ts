export interface VaultFolder {
  readonly folderId: string
  readonly label: string
}

export interface VaultFile {
  readonly path: string
  readonly content: string
}

export class VaultWriteConflict extends Error {}

export interface VaultSource {
  pickFolder(): Promise<VaultFolder | null>
  restoreFolder?(): Promise<VaultFolder | null>
  readFiles(): Promise<readonly VaultFile[]>
  readPromptFiles?(): Promise<readonly VaultFile[]>
  /** An expected value of null requires the file to be absent. */
  writeFile(
    relativePath: string,
    content: string,
    expectedContent?: string | null,
  ): Promise<void>
  subscribeToChanges?(listener: () => void): () => void
}
