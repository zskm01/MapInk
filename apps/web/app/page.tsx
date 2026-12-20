"use client";

import { useEffect, useRef, useState } from "react";
import { openBook, storageKey, type Book, type Draft } from "./board/model";
import Workspace from "./board/workspace";
import type { Clipboard } from "./board/edit";
import "./board/board.css";

export default function Home() {
  const [book, setBook] = useState<Book>();
  const [warning, warn] = useState("");
  const [clipboard, setClipboard] = useState<Clipboard>();
  const saved = useRef<string | null>(null);

  useEffect(() => {
    let live = true;
    queueMicrotask(() => {
      if (!live) return;
      try {
        saved.current = localStorage.getItem(storageKey);
        setBook(openBook(saved.current));
      } catch {
        warn("无法读取本地草稿。已保留原数据，请检查浏览器存储设置。");
      }
    });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (!book) return;
    try {
      if (localStorage.getItem(storageKey) !== saved.current) {
        throw new Error("其他窗口已更新草稿，本页暂停保存。请先保留未保存的内容，再刷新。");
      }
      const json = JSON.stringify(book);
      localStorage.setItem(storageKey, json);
      saved.current = json;
      queueMicrotask(() => warn(""));
    } catch (e) {
      const message = e instanceof DOMException ? "本地保存失败，请检查浏览器权限和可用空间。" : (e as Error).message;
      queueMicrotask(() => warn(message));
    }
  }, [book]);

  if (!book) return <p className="map-message" role="status">{warning || "正在打开地图白板…"}</p>;
  const draft = book.drafts.find(d => d.id === book.active)!;
  function patch(change: Partial<Draft>) {
    setBook(old => old && old.active === draft.id ? {
      ...old, drafts: old.drafts.map(d => d.id === draft.id ? { ...d, ...change } : d)
    } : old);
  }
  return <main className="board">
    <Workspace clipboard={clipboard} copy={setClipboard} key={draft.id} draft={draft} book={book} changeBook={setBook} patch={patch} />
    {warning && <div className="storage-alert" role="alert">{warning}</div>}
  </main>;
}
