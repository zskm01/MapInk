import assert from "node:assert/strict";
import test from "node:test";
import { liquidShape } from "../apps/web/app/board/liquid.ts";
import { bindToolDrag, toolPosition } from "../apps/web/app/board/tool-drag.ts";
import { colors, distance, metric, newDraft, openBook } from "../apps/web/app/board/model.ts";
import { backupText, readBackup, restoreCopies, storageKey } from "../apps/web/app/board/model.ts";
import { saveWarning, withWriteLock, writeIfUnchanged } from "../apps/web/app/board/storage.ts";

test("quota and permission errors preserve the stored draft and allow retry", () => {
  for (const reason of ["QuotaExceededError", "SecurityError"]) {
    let raw = "original", restricted = true;
    const store = {
      getItem() {
        if (restricted && reason === "SecurityError") throw new DOMException("",reason);
        return raw;
      },
      setItem(key, value) {
        if (restricted) throw new DOMException("",reason);
        raw = value;
      },
    };
    const write = () => writeIfUnchanged(store, "test", "original", "edited");
    assert.throws(write, error => saveWarning(error).includes("未保存"));
    assert.equal(raw, "original");
    restricted = false;
    assert.equal(write(), "edited");
    assert.equal(raw, "edited");
  }
});

test("stale windows never overwrite a different value or recreate a cleared draft on retry", () => {
  for (const current of ["another window", null]) {
    const store = {getItem: () => current, setItem: () => assert.fail("unexpected write")};
    const retry = () => writeIfUnchanged(store, "test", "old", "edit");
    assert.throws(retry, /其他窗口/);
    assert.throws(retry, /其他窗口/);
    assert.equal(writeIfUnchanged(store, "test", current, current), current);
  }
});

test("liquid tool selection settles exactly and reverses symmetrically", () => {
  for (const width of [35, 54, 64]) {
    const start = 4;
    const end = start + width * .5;
    const settled = liquidShape(end, end, width, 60);
    assert.deepEqual(settled, { left: end, width, clip: "none", shine: 50 });
    const forward = liquidShape(end, start, width, 60);
    const reverse = liquidShape(start, end, width, 60);
    assert.equal(forward.left, start);
    assert.equal(forward.width, width * 1.5);
    assert.equal(reverse.left, forward.left);
    assert.equal(reverse.clip, forward.clip);
    assert.match(forward.clip, /^path\("M /);
    assert.equal(reverse.shine + forward.shine, 100);
    assert.ok(forward.shine > 50);
  }
});

test("large tool jumps keep a bounded contour and stay inside the toolbar", () => {
  for (const width of [35, 54, 64]) {
    const far = 7 * (width + 3);
    for (const front of [0, far / 2, far]) {
      for (const tail of [0, far / 2, far]) {
        const shape = liquidShape(front, tail, width, 58);
        assert.ok(shape.left >= 0 && shape.left + shape.width <= far + width);
        assert.ok(shape.width >= width && shape.width <= 2 * width);
        assert.doesNotMatch(shape.clip, /NaN|Infinity/);
      }
    }
  }
  assert.equal(liquidShape(100, 0, 0, 0).clip, "none");
});

test("tool drag preserves the grip and previews by centre at desktop and phone widths", () => {
  for (const w of [35, 54, 64]) {
    const centres = Array.from({length:8}, (_, i) => 4 + w / 2 + i * (w + 2));
    const cursor = centres[2] + 11;
    assert.equal(toolPosition(centres, cursor, w, 11, 0).left, centres[2] - w / 2);
    assert.equal(toolPosition(centres, centres[3], w, 11, w).left, centres[3] - w / 2);
    assert.equal(toolPosition(centres, -1, w).left, 4);
    assert.equal(toolPosition(centres, 999, w).index, 7);
    const mid = (centres[1] + centres[2]) / 2;
    assert.equal(toolPosition(centres, mid - .1, w).index, 1);
    assert.equal(toolPosition(centres, mid + .1, w).index, 2);
  }
});

// Node-only pointer fixture. The final compatibility click is deliberately
// sent back to the capturing button, including after a cancelled gesture.
function toolbar() {
  class Element extends EventTarget {
    attrs = new Set();
    setAttribute(key) { this.attrs.add(key); }
    removeAttribute(key) { this.attrs.delete(key); }
    closest() { return this; }
    setPointerCapture(id) { this.capture = id; }
    hasPointerCapture(id) { return this.capture === id; }
    releasePointerCapture() { this.capture = null; }
    focus() {}
  }
  const host = new Element(), view = new EventTarget();
  view.Element = Element;
  host.ownerDocument = Object.assign(new EventTarget(), {defaultView:view});
  host.offsetWidth = 180;
  host.getBoundingClientRect = () => ({left:0,right:180,top:0,bottom:60,width:180});
  const commits = [], positions = [];
  let active = 0;
  const buttons = [0,1,2].map(i => Object.assign(new Element(), {
    parentElement:host, offsetWidth:60, offsetLeft:i * 60,
    click() { commits.push(i); active = i; },
  }));
  host.querySelector = () => buttons[active];
  host.querySelectorAll = () => buttons;
  const track = value => positions.push(value);
  const drag = bindToolDrag(host, {press:track,follow:track,settle:track});
  function send(type, x, y = 30, id = 1) {
    const e = Object.assign(new Event(type, {cancelable:true}), {
      pointerId:id, isPrimary:true, button:0, clientX:x, clientY:y, detail:1, key:"Escape",
    });
    Object.defineProperty(e, "target", {value:buttons[0]});
    return (type === "keydown" || type === "blur" ? view : host).dispatchEvent(e);
  }
  return {send,buttons,host,commits,positions,drag};
}

test("drag previews continuously, ignores a second pointer and commits exactly once", () => {
  const {send,buttons,host,commits,positions,drag} = toolbar();
  send("pointerdown", 30);
  send("pointermove", 90);
  assert.equal(positions.at(-1), 60);
  assert.ok(buttons[1].attrs.has("data-preview"));
  send("pointerup", 90, 30, 2);
  assert.deepEqual(commits, []);
  send("pointermove", 134);
  assert.equal(positions.at(-1), 104);
  send("pointerup", 134);
  assert.equal(send("click", 134), false);
  assert.deepEqual(commits, [2]);
  assert.equal(positions.at(-1), 120);
  assert.ok(!host.attrs.has("data-held"));
  assert.ok(buttons.every(b => !b.attrs.has("data-preview")));
  send("pointerdown", 30);
  send("pointerup", 31);
  assert.equal(send("click", 31), true);
  drag.dispose();
});

test("returning to the start, leaving the bar and cancellation restore the active tool", () => {
  for (const type of ["return", "outside", "pointercancel", "lostpointercapture", "blur", "keydown"]) {
    const {send,host,commits,positions,drag} = toolbar();
    send("pointerdown", 30);
    send("pointermove", 150);
    if (type === "return") send("pointerup", 30);
    else if (type === "outside") send("pointerup", 150, -10);
    else { send(type, 150); send("pointerup", 150); }
    assert.equal(send("click", 30), false);
    assert.deepEqual(commits, []);
    assert.equal(positions.at(-1), 0);
    assert.ok(!host.attrs.has("data-held"));
    drag.dispose();
  }
});

const a = { lon: 120.3, lat: 31.5 };
const b = { lon: 120.31, lat: 31.5 };
const mark = { id: "1", title: "住处", color: colors[0], kind: "pin", points: [a], note: "" };

test("blank, copied and original drafts have isolated content", () => {
  const first = newDraft("A", { center: a, zoom: 14 }, [mark]);
  const copy = newDraft("B", first.view, structuredClone(first.marks));
  const blank = newDraft("C", copy.view);
  copy.marks[0].title = "住处 B";
  const book = openBook(JSON.stringify({ active: copy.id, drafts: [first, copy, blank] }));
  assert.equal(book.drafts.find(d => d.id === book.active).marks[0].title, "住处 B");
  assert.equal(book.drafts[0].marks[0].title, "住处");
  assert.equal(book.drafts[2].marks.length, 0);
  assert.deepEqual(book.drafts[2].view, first.view);
});

test("invalid storage is rejected instead of replacing existing data", () => {
  assert.throws(() => openBook("broken"));
  assert.throws(() => openBook('{"active":"missing","drafts":[]}'));
  assert.equal(openBook(null).drafts.length, 1);
});

test("map distance, radius and saved plans have distinct labels", () => {
  assert.equal(distance(a, a), 0);
  assert.equal(Math.round(distance(a, b)), 948);
  const line = { ...mark, points: [a, b] };
  assert.equal(metric({ ...line, kind: "circle" }), "半径 948 米");
  assert.equal(metric({ ...line, kind: "measure" }), "直线 948 米");
  const plan = { mode: "transit", departure: "21:30", duration_seconds: 780, distance_meters: 1500 };
  assert.equal(metric({ ...line, kind: "route", plan }), "21:30 出发 · 公交地铁 · 1.50 公里 · 约 13 分钟");
});

import { copies, hitsStroke, inBox, shifted, toggle } from "../apps/web/app/board/edit.ts";

test("multi-selection toggles independently; a box catches crossing lines in any direction", () => {
  assert.deepEqual(toggle(toggle(["A"], "B"), "A"), ["B"]);
  const project = p => ({x:p.lon,y:p.lat});
  const start = {x:9,y:9}, end = {x:3,y:3};
  const line = { ...mark, kind:"measure", points:[{lon:1,lat:4},{lon:14,lat:7}] };
  assert.ok(inBox(line,project,start,end));
  assert.ok(!inBox({...line,kind:"circle"},project,start,end));
  assert.ok(!inBox({...line,points:[{lon:1,lat:4},{lon:1,lat:7}]},project,start,end));
});

test("stroke eraser hits between samples and handles repeated points", () => {
  const pen = [{x:0,y:0},{x:0,y:0},{x:80,y:60}];
  assert.ok(hitsStroke(pen,{x:40,y:31},3));
  assert.ok(!hitsStroke(pen,{x:40,y:40},3));
  assert.ok(!hitsStroke(pen,{x:120,y:90},3));
});

test("drag transforms all points while leaving saved navigation untouched", () => {
  const circle = { ...mark,kind:"circle",points:[a,b] };
  const moved = shifted(circle,a,{lon:109,lat:34});
  assert.equal(moved.points[0].lon,109);
  assert.equal(moved.points[0].lat,34);
  assert.equal(metric(moved),metric(circle));
  const route = {...circle,kind:"route"};
  assert.equal(shifted(route,a,b),route);
  assert.deepEqual(circle.points,[a,b]);
});

test("duplicates get fresh IDs and keep stroke width; cross-draft paste preserves coordinates", () => {
  const pen = {...mark,kind:"pen",width:8,points:[a,b]};
  const [copy] = copies([pen],13,true);
  assert.notEqual(copy.id,pen.id);
  assert.notEqual(copy.points[0].lon,a.lon);
  assert.equal(copy.width,8);
  const [paste] = copies([pen],13,false);
  assert.deepEqual(paste.points,pen.points);
  assert.notEqual(paste.points,pen.points);
  const draft = newDraft("画笔",undefined,[paste]);
  const saved = openBook(JSON.stringify({active:draft.id,drafts:[draft]}));
  assert.equal(saved.drafts[0].marks[0].width,8);
});

import { applyTrip, connect, detachMissing, movement, pendingTrips, previousPlace, queryFor, snapshot, unpack } from "../apps/web/app/board/commute.ts";

const work = { ...mark, id:"office", title:"公司", points:[b] };
const ride = { ...mark, kind:"route", id:"route", title:"住处 → 公司", points:[a,b],
  plan: { mode:"bicycling",duration_seconds:780,distance_meters:3500,instructions:[],fetched_at:"2026-12-20" } };
const homeStop = {title:"住处", point:a, id:mark.id};
const workStop = {title:"公司", point:b, id:work.id};
const choice = {route:ride,trip:queryFor(a,b,"bicycling",{},"","fast")};
const commute = connect([mark,work],[choice],homeStop,workStop,colors[0]);
const movedHome = { ...mark,points:[{lon:120.302,lat:31.51}] };
const movedCommute = [movedHome,...commute.slice(1)];

function sampleBook() {
  const draft = newDraft("通勤", undefined, structuredClone(commute));
  return {active:draft.id, drafts:[draft]};
}

test("MapInk keeps the original v1 storage key, active draft and backup format", () => {
  const originalKey = "mapink.board.v1";
  const original = sampleBook();
  original.drafts.unshift(newDraft("另一张草稿"));
  const data = new Map([[originalKey,JSON.stringify(original)]]);
  const loaded = openBook(data.get(storageKey) ?? null);
  assert.deepEqual(loaded,original);
  assert.deepEqual(readBackup(JSON.stringify({format:originalKey,book:original})),loaded);
  assert.deepEqual(JSON.parse(backupText(loaded)),{format:originalKey,book:original});
  assert.equal(storageKey,originalKey);
});

test("older local backup files import explicitly and re-export in the public format", () => {
  const book = sampleBook();
  const restored = readBackup(JSON.stringify({format:"tracelucent.board.v1",book}));
  assert.deepEqual(restored,book);
  assert.equal(JSON.parse(backupText(restored)).format,"mapink.board.v1");
  assert.throws(() => readBackup(JSON.stringify({format:"tracelucent.board.v1",book:{}})));
});

test("preview and repeated restore only append independent drafts and retain commute links", () => {
  const original = sampleBook();
  const saved = JSON.stringify(original);
  const preview = readBackup(backupText(original));
  assert.deepEqual(preview, original);
  assert.equal(JSON.stringify(original), saved);
  const once = restoreCopies(original, preview);
  const twice = restoreCopies(once, preview);
  assert.equal(twice.active, original.active);
  assert.equal(new Set(twice.drafts.map(d => d.id)).size, 3);
  const restored = twice.drafts[1];
  assert.deepEqual(restored.marks, commute);
  restored.marks[0].points[0].lat += 0.1;
  restored.view.zoom = 7;
  assert.equal(pendingTrips(restored.marks).size, 1);
  assert.equal(pendingTrips(twice.drafts[2].marks).size, 0);
  assert.equal(JSON.stringify(original), saved);
  assert.deepEqual(readBackup(backupText(twice)), openBook(JSON.stringify(twice)));
});

test("unrecognized, damaged, empty and partial backups fail as a whole", () => {
  const book = sampleBook();
  const good = backupText(book);
  const broken = restoreCopies(book,book);
  delete broken.drafts[1].marks[2].plan.distance_meters;
  for (const input of ["", "null", "{", "{}", JSON.stringify(book), good.replace(storageKey,"v2"),
    backupText(broken), JSON.stringify({format:storageKey,book:{drafts:[],active:"a"}})]) {
    assert.throws(() => readBackup(input));
  }
  assert.equal(backupText(book), good);
});

test("quota failure after import preserves the original value and the exportable in-memory edit", () => {
  const original = sampleBook();
  const old = JSON.stringify(original);
  const edited = restoreCopies(original, sampleBook());
  edited.drafts[1].name = "未保存";
  const store = {
    getItem: () => old,
    setItem() { throw new DOMException("", "QuotaExceededError"); },
  };
  assert.throws(() => writeIfUnchanged(store,storageKey,old,JSON.stringify(edited)));
  assert.deepEqual(readBackup(backupText(edited)), edited);
  assert.deepEqual(openBook(store.getItem()), original);
});

test("serialized writers compare inside the lock and the fallback still checks for conflict", async () => {
  let raw = "original", queue = Promise.resolve();
  const store = {getItem: () => raw, setItem: (_,value) => { raw = value; }};
  const locks = { request(key,write) {
    assert.equal(key,storageKey);
    const next = queue.then(write);
    queue = next.catch(() => {});
    return next;
  }};
  const save = (value, manager) => withWriteLock(storageKey,manager,() =>
    writeIfUnchanged(store,storageKey,"original",value));
  const first = save("first", locks);
  const second = save("second", locks);
  await first;
  await assert.rejects(second,/其他窗口/);
  await assert.rejects(save("fallback"),/其他窗口/);
  assert.equal(raw, "first");
});

test("v1 accepts independent duplicate drafts, old pen widths and snapshots without city details", () => {
  const book = sampleBook();
  const original = book.drafts[0];
  original.marks.push({...mark,id:"pen",kind:"pen",points:[a,b]}, {...ride,id:"saved"});
  book.drafts.push({...structuredClone(original),id:"copy"});
  assert.deepEqual(openBook(JSON.stringify(book)), book);
});

test("v1 requires unique draft ids and unique object ids within each draft", () => {
  const book = sampleBook();
  book.drafts.push(structuredClone(book.drafts[0]));
  assert.throws(() => openBook(JSON.stringify(book)));
  book.drafts.pop();
  book.drafts[0].marks.push(mark);
  assert.throws(() => openBook(JSON.stringify(book)));
});

test("v1 rejects invalid references, non-numeric route metrics and malformed nested values", () => {
  for (const patch of [
    {distance_meters:undefined}, {duration_seconds:undefined}, {distance_meters:-1},
    {duration_seconds:"780"}, {instructions:[{}]}, {rides:[null]}, {fare:"unknown"},
    {link:{...commute[2].plan.link,from:"missing"}},
    {link:{...commute[2].plan.link,to:"route"}},
    {link:{...commute[2].plan.link,previous:{duration:20}}},
  ]) {
    const book = sampleBook();
    Object.assign(book.drafts[0].marks[2].plan,patch);
    assert.throws(() => openBook(JSON.stringify(book)), JSON.stringify(patch));
  }
  assert.throws(() => openBook(""));
});

test("only linked endpoints trigger refresh; stale responses cannot overwrite a later move or undo", () => {
  assert.equal(pendingTrips(commute).size,0);
  assert.equal(pendingTrips([movedHome,work,ride]).size,0);
  const key = JSON.stringify(pendingTrips(movedCommute).get("route"));
  const next = {plan:{...ride.plan,duration_seconds:600},points:[movedHome.points[0],b]};
  const other = {...mark,id:"other",note:"查询期间添加的备注"};
  const updated = applyTrip([...movedCommute,other],key,next);
  assert.equal(updated[3],other);
  assert.equal(updated[2].plan.duration_seconds,600);
  assert.deepEqual(previousPlace(updated[2]),a);
  assert.equal(movement(updated[2].plan),"比上次快 3 分钟");
  assert.equal(pendingTrips(updated).size,0);
  assert.deepEqual(applyTrip(commute,key,next),commute);
  const again = [{...mark,points:[{lon:120.26,lat:31.51}]},work,commute[2]];
  assert.deepEqual(applyTrip(again,key,next),again);
  assert.deepEqual(applyTrip(updated,key,next),updated);
});

test("a bicycle and a transit link share pins, keep mode-specific options and resolve independently", () => {
  const transit = {...ride,id:"bus",plan:{...ride.plan,mode:"transit",city:"无锡市",destination_city:"无锡市",departure:"08:00"}};
  const both = connect([], [choice,{route:transit,trip:queryFor(a,b,"transit",{},"08:00","walk")}],
    homeStop,workStop,colors[0]);
  assert.equal(both.length,4);
  assert.equal(both[2].plan.link.from,both[3].plan.link.from);
  const next = both.map((m,i) => i === 0 ? {...m,points:movedHome.points} : m);
  const pending = pendingTrips(next);
  assert.equal(pending.size,2);
  assert.equal(pending.get("bus").city,"");
  assert.equal(pending.get("bus").destination_city,"无锡市");
  const bus = applyTrip(next,JSON.stringify(pending.get("bus")),
    {plan:{...transit.plan,city:"苏州市"},points:[movedHome.points[0],b]});
  assert.equal(bus[3].plan.link.city,"苏州市");
  const back = pendingTrips(bus.map((m,i) => i === 1 ? {...m,points:[a]} : m)).get("bus");
  assert.equal(back.city,"苏州市");
  assert.equal(back.destination_city,"");
  const legacy = {...both[3],plan:{...both[3].plan,city:undefined,destination_city:undefined}};
  const refresh = pendingTrips([...next.slice(0,3),legacy]).get("bus");
  assert.equal(refresh.city,"");
  assert.equal(refresh.destination_city,"");
  assert.equal(pending.get("bus").departure,"08:00");
  assert.equal(pending.get("bus").preference,"walk");
  assert.equal(pending.get("route").city,undefined);
  const updated = applyTrip(next,JSON.stringify(pending.get("route")),ride);
  assert.equal(pendingTrips(updated).size,1);
  assert.equal(updated[3],both[3]);
  const restored = openBook(JSON.stringify({active:"draft",drafts:[{...newDraft("通勤"),id:"draft",marks:updated}]}));
  assert.equal(pendingTrips(restored.drafts[0].marks).size,1);
});

test("detach, endpoint removal and partial pastes leave a static snapshot", () => {
  assert.equal(snapshot(commute[2]).plan.link,undefined);
  assert.equal(detachMissing(commute.slice(1))[1].plan.link,undefined);
  const [partial] = copies([commute[2]],12,false);
  assert.equal(partial.plan.link,undefined);
  const [homePin,workPin,route] = copies(commute,12,false);
  assert.equal(route.plan.link.from,homePin.id);
  assert.equal(route.plan.link.to,workPin.id);
  assert.notEqual(homePin.id,mark.id);
  assert.equal(commute[2].plan.link.from,mark.id);
});

test("comparison retains distinct plans without persisting all options in the chosen route", () => {
  const r = {...ride.plan,polyline:[a,b]};
  const options = unpack({...r,alternatives:[{...r,duration_seconds:600}]});
  assert.equal(options.length,2);
  assert.equal(options[1].plan.duration_seconds,600);
  assert.equal(options[0].plan.alternatives,undefined);
});
