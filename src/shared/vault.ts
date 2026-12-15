export interface VaultFolder {
  readonly folderId: string
  readonly label: string
}

export interface VaultFile {
  readonly path: string
  readonly content: string
}

export interface VaultSource {
  pickFolder(): Promise<VaultFolder | null>
  restoreFolder?(): Promise<VaultFolder | null>
  readFiles(): Promise<readonly VaultFile[]>
  readPromptFiles?(): Promise<readonly VaultFile[]>
  writeFile(relativePath: string, content: string): Promise<void>
  subscribeToChanges?(listener: () => void): () => void
}
