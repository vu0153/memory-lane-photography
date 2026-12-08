import test from "node:test";
import assert from "node:assert/strict";
import {validateDelivery,buildStudio,onRequestGet} from "../functions/api/ai/admin/studio.js";

const ok={source:"booking",source_id:"32",drive_url:"https://drive.google.com/drive/folders/1VCvfdj_f0WVV_3BkyrR-WaNXoETid7wS?usp=sharing",photo_count:40,note:"",cover:""};
test("delivery validation",()=>{
 assert.equal(validateDelivery(ok),null);
 assert.equal(validateDelivery({...ok,source:"ai_quote",source_id:"0a55a5a8-aca9-4d1b-a623-a043cb82736a"}),null);
 assert.ok(validateDelivery({...ok,drive_url:"https://evil.example/drive.google.com/x"}));
 assert.ok(validateDelivery({...ok,drive_url:"https://drive.google.com.evil.example/folders/abcdefghij"}));
 assert.ok(validateDelivery({...ok,photo_count:0}));
 assert.ok(validateDelivery({...ok,source:"ai_quote",source_id:"32"}),"AI quotes use uuids");
 assert.ok(validateDelivery({...ok,cover:"data:image/png;base64,iVBORw0KGgo"+"A".repeat(200)}),"only WebP covers");
 assert.equal(validateDelivery({...ok,cover:"data:image/webp;base64,UklGR"+"A".repeat(200)}),null);
 assert.ok(validateDelivery({...ok,style_key:"disco"}));
});
test("studio list joins booked jobs with delivery state and quote style",()=>{
 const jobs=[{source:"booking",source_id:32,name:"Courtney",service:"Friends",date:"2026-12-13",status:"booked",price:200,paid:0,outstanding:200,ref:null},
  {source:"ai_quote",source_id:"0a55a5a8-aca9-4d1b-a623-a043cb82736a",name:"Vivienne",service:"Family",date:"2026-12-01",status:"completed",price:285,paid:0,outstanding:285,ref:"ML-2026-1631"}];
 const rows=[{source:"booking",source_id:"32",status:"ready_to_deliver",drive_url:ok.drive_url,photo_count:40,has_cover:true,style_key:"timeless_bw"}];
 const quotes=[{id:"0a55a5a8-aca9-4d1b-a623-a043cb82736a",package:{details:{style_key:"golden_hour"}}}];
 const s=buildStudio({jobs,studioRows:rows,aiQuotes:quotes,today:"2026-12-08"});
 const c=s.find(j=>j.name==="Courtney"),v=s.find(j=>j.name==="Vivienne");
 assert.equal(c.status,"ready_to_deliver");assert.equal(c.style_name,"Timeless Black & White");assert.equal(c.shoot_done,false);
 assert.equal(v.status,"awaiting_edit");assert.equal(v.style_key,"golden_hour");assert.equal(v.shoot_done,true);
});
test("studio API is off on unknown hosts",async()=>{
 const r=await onRequestGet({request:new Request("https://evil.example/api/ai/admin/studio"),env:{}});
 assert.equal(r.status,404);
});
