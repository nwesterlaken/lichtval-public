/**
 * Where the content lives. In production that is the GitHub repository
 * (GitHubStore); for trying Lichtval out and for developing it, the files on
 * disk (LocalStore). The series, order and settings logic in content.ts only
 * talks to this interface.
 */

/** The repository at one moment: every file path with its git blob sha. */
export type Snapshot = { ref: string; files: Map<string, string> };

/** A file to write (text or an uploaded blob) or to delete. */
export type Change =
  | { path: string; content: string }
  | { path: string; sha: string }
  | { path: string; delete: true };

export interface Store {
  /** Throws when the current user may not change the site. */
  assertCanWrite(): Promise<void>;
  snapshot(): Promise<Snapshot>;
  read(snapshot: Snapshot, path: string): Promise<string | null>;
  readBlob(sha: string): Promise<Uint8Array>;
  /** Stores bytes without committing them; returns their blob sha. */
  createBlob(bytes: Uint8Array): Promise<string>;
  /**
   * Writes the changes on top of `snapshot` in one commit. Returns null when
   * the content changed since the snapshot, so the caller can try again.
   */
  commit(snapshot: Snapshot, changes: Change[], message: string): Promise<string | null>;
}
