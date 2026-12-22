import assert from "node:assert/strict";
import test from "node:test";
import { completed, lesson, practiceBook } from "../apps/web/app/board/learning.ts";
import { newDraft, openBook, backupText, readBackup } from "../apps/web/app/board/model.ts";
import { loadMap } from "../apps/web/app/components/amap.ts";
import { getState } from "../apps/web/app/setup/api.ts";

test("source onboarding reads capability flags only and keeps credentials externally managed", async t => {
  const mock = t.mock.method(globalThis,"fetch",async () => Response.json({map:true,queries:false}));
  assert.deepEqual(await getState(),{map:true,queries:false,managed:["map","queries"],token:"",broken:false});
  assert.equal(mock.mock.calls[0].arguments[0],"/api/board/capabilities");
  mock.mock.mockImplementation(async () => Response.json({map:"unknown"}));
  await assert.rejects(getState(),/无法识别/);
});

test("learning starts with one draft and never overwrites an existing book", () => {
  const practice = newDraft("练习");
  const original = openBook(null);
  const raw = backupText(original);
  assert.deepEqual(practiceBook(undefined,practice).drafts,[practice]);
  const updated = practiceBook(original, practice);
  assert.equal(updated.active,practice.id);
  assert.equal(updated.drafts.length,2);
  assert.deepEqual(readBackup(backupText(updated)).drafts[1],original.drafts[0]);
  assert.equal(backupText(original),raw);
});

test("a new matching object advances the lesson, not edits, previews or deletions", () => {
  const mark = {id:"one",kind:"pin"};
  const task = lesson(0,false);
  assert.equal(completed(task,[],[mark]),true);
  assert.equal(completed(task,[mark],[{...mark,title:"changed"}]),false);
  assert.equal(completed(task,[mark],[]),false);
  assert.equal(completed(task,[mark],[mark,{id:"two",kind:"pen"}]),false);
  assert.equal(lesson(1,true).tool,"text");
  assert.equal(lesson(2,false).tool,"measure");
  assert.equal(lesson(2,true).tool,"route");
  assert.equal(lesson(3,true).tool,undefined);
});

test("a failed preview configuration fetch can be retried in the same document",async t => {
  globalThis.window = {};
  t.after(() => {delete globalThis.window;});
  const fetch = t.mock.method(globalThis,"fetch",async () => ({ok:false}));
  await assert.rejects(loadMap("/preview-api/test"),/地图配置/);
  await assert.rejects(loadMap(),/地图配置/);
  assert.deepEqual(fetch.mock.calls.map(c=>c.arguments[0]),["/preview-api/test/api/map-config","/api/map-config"]);
});
