const src=require('fs').readFileSync(__dirname+'/quick-todo-parse.test.js','utf8').split("const TODAY")[0];
eval(src.replace(/^const test = .*$/m,'').replace(/^const assert = .*$/m,'const assert=require("node:assert/strict");'));
const ctx=load();
const d={todayJalali:'۱۴۰۵/۰۷/۰۵',durationMin:30,category:'general'};
for (const t of ['شنبه 4 جلسه با تیم','پنجشنبه ۱۸ مهمانی']) { console.log(t, JSON.stringify(ctx._splitQuickTodoChunks(t)), JSON.stringify(ctx._parseQuickTodos(t,d).map(x=>[x.title,x.time])), JSON.stringify(ctx._quickTodoBareHour(t))); }
