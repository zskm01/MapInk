import { Glass } from "./motion";
import type { Lesson } from "./learning";

export function LessonCard({task,step,advance,leave,drafts,saved}:{
  task:Lesson;step:number;advance:(step:number)=>void;leave:()=>void;drafts:()=>void;saved:boolean;
}) {
  return <Glass className="lesson" aria-label="新手练习">
    <div aria-live="polite"><strong>{step+1} / 4　{task.title}</strong>
      <p>{task.hint}</p>
      {!task.tool && <small>{saved?"练习稿已保存在当前浏览器。":"请先确认草稿保存状态。"}</small>}
    </div>
    <div className="row actions">
      {step>0 && <button onClick={() => advance(step-1)}>上一步</button>}
      <button onClick={leave}>{task.tool?"退出教学":"完成"}</button>
      {task.tool?<button onClick={() => advance(step+1)}>跳过这步</button>:<button onClick={drafts}>查看草稿</button>}
    </div>
  </Glass>;
}
