"use client";

import { useEffect, useRef, useState } from "react";
import { backupText, newDraft, openBook, storageKey, validateBook, type Book, type Draft } from "./board/model";
import { explain, getState, localEdition } from "./setup/api";
import { practiceBook } from "./board/learning";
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
  const [queries, setQueries] = useState(true);
  const [practice, teach] = useState("");
  const [bootError, setBootError] = useState("");
  const [rescue, setRescue] = useState<Book>();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    queueMicrotask(async () => {
      if (!live) return;
      let initial: Book;
      try {
        saved.current = localStorage.getItem(storageKey);
        initial = openBook(saved.current);
      } catch {
        setFailedRead({raw:saved.current});
        return;
      }
      try {
        const state = await getState(controller.signal);
        if (!live) return;
        if (!state.map) { location.replace("/setup/"); return; }
        setQueries(state.queries);
      } catch (error) {
        if (!live) return;
        if (localEdition) {
          setBootError(explain(error));
          if (saved.current) setRescue(initial);
          return;
        }
        // An older or offline source API must not block access to existing local drafts.
      }
      if (location.hash === "#learn") {
        history.replaceState(null,"","/");
        const draft = newDraft("练习 · 第一张地图");
        teach(draft.id);
        setBook(practiceBook(saved.current === null ? undefined : initial,draft));
      } else {
        if (saved.current !== null) loaded.current = initial;
        setBook(initial);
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
      controller.abort();
      window.removeEventListener("storage", external);
      window.removeEventListener("beforeunload", protect);
    };
  }, []);
  useEffect(() => {
    if (!book || (loaded.current === book && attempt === 0)) return;
    loaded.current = null;
    let live = true;
    dirty.current = true;
    queueMicrotask(() => { if (live) setSaving(true); });
    void withWriteLock(storageKey, navigator.locks, () => {
      if (!live) return;
      const json = JSON.stringify(validateBook(book));
      saved.current = writeIfUnchanged(localStorage, storageKey, saved.current, json);
      dirty.current = false;
    }).then(() => {
      if (live) { warn(""); setSaving(false); }
    }, error => {
      if (live) { warn(saveWarning(error)); setSaving(false); }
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
  if (bootError) return <main className="board"><div className="storage-alert" role="alert">
    <p>{bootError}</p>
    <button onClick={() => location.reload()}>重试</button>
    {rescue && <button onClick={() => downloadDrafts(backupText(rescue))}>导出全部草稿</button>}
  </div></main>;
  if (!book) return <p className="map-message" role="status">正在打开地图白板…</p>;
  const draft = book.drafts.find(d => d.id === book.active)!;
  function patch(change: Partial<Draft>) {
    setBook(old => old && old.active === draft.id ? {
      ...old, drafts: old.drafts.map(d => d.id === draft.id ? { ...d, ...change } : d)
    } : old);
  }
  return <main className="board">
    <Workspace clipboard={clipboard} copy={setClipboard} key={draft.id} draft={draft} book={book} changeBook={setBook} patch={patch}
      queries={queries} practice={practice === draft.id} saved={!saving && !warning}
      leavePractice={() => teach("")} startPractice={() => {
        const next = newDraft("练习 · 第一张地图",draft.view);
        teach(next.id);
        setBook(practiceBook(book,next));
      }}/>
    {warning && <div className="storage-alert" role="alert">
      {warning}
      <div className="row actions">
        <button className="primary" onClick={() => downloadDrafts(backupText(book))}>导出本页全部草稿</button>
        <button onClick={() => retry(n => n + 1)}>重试保存</button>
      </div>
    </div>}
  </main>;
}
