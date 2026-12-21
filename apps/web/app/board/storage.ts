type Store = Pick<Storage, "getItem" | "setItem">;

export function writeIfUnchanged(store: Store, key: string, expected: string | null, next: string) {
  if (store.getItem(key) !== expected) {
    throw new Error("其他窗口已更新草稿，已暂停保存。请先导出本页，再刷新核对。");
  }
  if (next !== expected) store.setItem(key, next);
  return next;
}

export async function withWriteLock(key: string, locks: LockManager | undefined, write: () => void) {
  if (locks) await locks.request(key, write);
  else write();
}

export function downloadDrafts(raw: string, damaged = false) {
  const blob = new Blob([raw], {type: damaged ? "text/plain" : "application/json"});
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  link.download = damaged ? `MapInk-raw-${stamp}.txt` : `MapInk-${stamp}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function saveWarning(error: unknown) {
  if (error instanceof DOMException) {
    return error.name === "QuotaExceededError"
      ? "浏览器存储空间不足，当前修改未保存。请勿直接刷新。"
      : "无法使用浏览器存储，当前修改未保存。请检查网站存储权限。";
  }
  return error instanceof Error ? error.message : "本地保存失败，当前修改未保存。";
}
