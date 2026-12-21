"use client";

import { useEffect, useRef, useState } from "react";
import { backupText, openBook, storageKey, validateBook, type Book, type Draft } from "./board/model";
import { downloadDrafts, saveWarning, withWriteLock, writeIfUnchanged } from "./board/storage";
import Workspace from "./board/workspace";
import type { Clipboard } from "./board/edit";
import "./board/board.css";

export default function Home() {
  const [book, setBook] = useState<Book>();
  const [warning, warn] = useState("");
  const [clipboard, setClipboard] = useState<Clipboard>();
  const saved = useRef<string | null>(null);
  const loaded = useRef<Book | null>(null);
  const [failedRead, setFailedRead] = useState<{raw:string | null}>();
  const [attempt, retry] = useState(0);
  const dirty = useRef(false);

  useEffect(() => {
    let live = true;
    queueMicrotask(() => {
      if (!live) return;
      try {
        saved.current = localStorage.getItem(storageKey);
        const initial = openBook(saved.current);
        if (saved.current !== null) loaded.current = initial;
        setBook(initial);
      } catch {
        setFailedRead({raw:saved.current});
      }
    });
    function external(event: StorageEvent) {
      if (event.key !== storageKey && event.key !== null) return;
      try {
        if (event.storageArea === localStorage && localStorage.getItem(storageKey) !== saved.current) {
          warn("其他窗口已更新草稿。请先导出本页需要保留的内容，再刷新核对。");
        }
      } catch (error) {
        warn(saveWarning(error));
      }
    }
    function protect(event: BeforeUnloadEvent) {
      if (!dirty.current) return;
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("storage", external);
    window.addEventListener("beforeunload", protect);
    return () => {
      live = false;
      window.removeEventListener("storage", external);
      window.removeEventListener("beforeunload", protect);
    };
  }, []);
  useEffect(() => {
    if (!book || (loaded.current === book && attempt === 0)) return;
    loaded.current = null;
    let live = true;
    dirty.current = true;
    void withWriteLock(storageKey, navigator.locks, () => {
      if (!live) return;
      const json = JSON.stringify(validateBook(book));
      saved.current = writeIfUnchanged(localStorage, storageKey, saved.current, json);
      dirty.current = false;
    }).then(() => {
      if (live) warn("");
    }, error => {
      if (live) warn(saveWarning(error));
    });
    return () => { live = false; };
  }, [book, attempt]);

  if (failedRead) {
    const raw = failedRead.raw;
    return <main className="board">
      <section className="storage-alert" role="alert">
        <strong>无法打开本地草稿</strong>
        <p>{raw === null ? "请检查浏览器的网站存储权限，允许后再试。" :
          "草稿内容不完整或有关联错误，已暂停写入。请先下载原始数据并妥善保管，勿清除站点数据。可用其他浏览器导入之前的有效备份。"}</p>
        <div className="row actions">
          {raw !== null && <button className="primary" onClick={() => downloadDrafts(raw, true)}>下载原始数据</button>}
          <button onClick={() => location.reload()}>重新读取</button>
        </div>
      </section>
    </main>;
  }
  if (!book) return <p className="map-message" role="status">正在打开地图白板…</p>;
  const draft = book.drafts.find(d => d.id === book.active)!;
  function patch(change: Partial<Draft>) {
    setBook(old => old && old.active === draft.id ? {
      ...old, drafts: old.drafts.map(d => d.id === draft.id ? { ...d, ...change } : d)
    } : old);
  }
  return <main className="board">
    <Workspace clipboard={clipboard} copy={setClipboard} key={draft.id} draft={draft} book={book} changeBook={setBook} patch={patch} />
    {warning && <div className="storage-alert" role="alert">
      {warning}
      <div className="row actions">
        <button className="primary" onClick={() => downloadDrafts(backupText(book))}>导出本页全部草稿</button>
        <button onClick={() => retry(n => n + 1)}>重试保存</button>
      </div>
    </div>}
  </main>;
}
