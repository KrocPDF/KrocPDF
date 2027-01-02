// Lightweight in-memory handoff for files dropped on the homepage hero dropzone.
// Files stay strictly in browser memory and are cleared immediately upon consumption.
let pendingFiles: File[] = [];

export function setPendingDroppedFiles(files: File[]): void {
  pendingFiles = files;
}

export function consumePendingDroppedFiles(): File[] {
  const files = pendingFiles;
  pendingFiles = [];
  return files;
}
