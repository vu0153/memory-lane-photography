import test from "node:test";
import assert from "node:assert/strict";
import {buildReports} from "../functions/api/ai/admin/reports.js";

const base={sessions:[],tasks:[],changes:[],deptReports:[],bookings:[],
 registry:[{slug:"studio_operations",launch_state:"preview"},{slug:"finance",launch_state:"preview"}],today:"2026-12-11"};
const finance={jobs:[{status:"booked",date:"2026-12-13",name:"Courtney",ref:"ML-2026-1629",source:"ai_quote",paid:0}],
 summary:{received_month:0,outstanding:0},report:{lines:[],alerts:[]}};

test("home lists what needs Ricky, with the tab to open", () => {
 const r=buildReports({...base,locale:"en-AU",finance,quotes:[{status:"pending_review",created_at:"2026-12-10"},{status:"needs_owner",created_at:"2026-12-09"}],
  studio:[{date:"2026-12-13",name:"Courtney",ref:"ML-2026-1629",status:"awaiting_edit"}]});
 const todo=r.home.todo;
 assert.equal(todo[0].open,"aiInbox"); assert.match(todo[0].text,/waiting for your price/);
 assert.ok(todo.some(x=>/Gmail/.test(x.text)&&x.open===null));
 assert.ok(todo.some(x=>x.open==="studio"&&/no style/.test(x.text)));
 assert.equal(r.home.upcoming[0].name,"Courtney");
});
test("home never names the internal departments", () => {
 const r=buildReports({...base,locale:"vi-VN",finance,quotes:[{status:"pending_review",created_at:"2026-12-10"}],studio:[]});
 const text=JSON.stringify(r.home);
 for(const n of ["Sophie","Ben","Felix","Oscar","Mia"])assert.ok(!text.includes(n),n);
});
test("empty studio gives an empty to-do list", () => {
 const r=buildReports({...base,locale:"en-AU",finance:{...finance,jobs:[]},quotes:[],studio:[]});
 assert.deepEqual(r.home.todo,[]); assert.deepEqual(r.home.upcoming,[]);
});
