import type { Book, Draft, Mark, Tool } from "./model";

export type Lesson = { tool?:Tool; title:string; hint:string };

export function practiceBook(original:Book | undefined, draft:Draft):Book {
  return {active:draft.id, drafts:[draft,...(original?.drafts ?? [])]};
}

export function completed(task:Lesson, before:Mark[], after:Mark[]) {
  if (!task.tool || after.length <= before.length) return false;
  const ids = new Set(before.map(mark => mark.id));
  return after.some(mark => mark.kind === task.tool && !ids.has(mark.id));
}

export function lesson(step:number,queries:boolean):Lesson {
  if (step===0) return {tool:"pin",title:"标出第一个地点",
    hint:queries?"选下方「标记」，点地图并命名。也可以搜索地点，点加号添加。":"选下方「标记」，点一下地图，给地点起个名字并确认。"};
  if (step===1) return {tool:"text",title:"留下一句提醒",
    hint:"选「便签」点地图，写下「周五去看看」。也可以在移动模式双击空白处。"};
  if (step===2) return queries ? {tool:"route",title:"试一条步行路线",
    hint:"选「路线」，点起点和终点。查询会把坐标发送给高德，选择方案后保存到地图。"} :
    {tool:"measure",title:"量一量直线距离",hint:"选「测距」，依次点击两处位置。直线距离和实际步行里程可能不同。"};
  return {title:"找回这张地图",hint:"从左上角的草稿名打开「我的草稿」。换浏览器或清理站点数据前，记得导出备份。"};
}
