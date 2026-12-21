import { useRef, useState } from "react";
import { DownloadSimpleIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { backupText, readBackup, restoreCopies, type Book } from "./model";
import { downloadDrafts } from "./storage";

export function Backup({ book, change }: { book: Book; change: (book: Book) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Book>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function inspect(file: File) {
    setNotice("");
    setError("");
    setPreview(undefined);
    if (file.size > 32 * 1024 * 1024) {
      setError("备份文件超过 32 MB，未导入。");
      return;
    }
    setBusy(true);
    try {
      setPreview(readBackup(await file.text()));
    } catch {
      setError("无法读取此备份。请选择完整的 MapInk v1 备份文件。现有草稿未改动。");
    } finally {
      setBusy(false);
    }
  }

  function restore(incoming: Book) {
    change(restoreCopies(book, incoming));
    setNotice("已在列表末尾追加 " + incoming.drafts.length + " 份恢复副本。");
    setPreview(undefined);
  }

  return <details className="draft-backup">
    <summary>备份与恢复</summary>
    <small>整本备份包含地点和私人备注，明文保存到本机。请妥善保管，仅导入可信文件。</small>
    <div className="row actions">
      <button onClick={() => downloadDrafts(backupText(book))}><DownloadSimpleIcon />导出全部</button>
      <button disabled={busy} onClick={() => input.current?.click()}><UploadSimpleIcon />选择备份</button>
      <input hidden type="file" accept=".json,application/json" ref={input} aria-label="选择草稿备份"
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void inspect(file);
        }} />
    </div>
    {busy && <small role="status">正在检查文件…</small>}
    {error && <small role="alert">{error}</small>}
    {notice && <small role="status">{notice}</small>}
    {preview && <>
      <strong>待导入 · {preview.drafts.length} 张草稿</strong>
      <ol>{preview.drafts.map(d => <li key={d.id}>{d.name || "未命名地图"} · {d.marks.length} 项</li>)}</ol>
      <small>只追加副本，不覆盖或切换当前草稿。之后打开含待重算通勤的副本时，可能发起高德查询。</small>
      <div className="row actions">
        <button onClick={() => setPreview(undefined)}>取消导入</button>
        <button className="primary" onClick={() => restore(preview)}>追加副本</button>
      </div>
    </>}
  </details>;
}
