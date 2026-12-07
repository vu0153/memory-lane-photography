import test from "node:test";
import assert from "node:assert/strict";
import {aiProject,STAGING_URL,PRODUCTION_URL} from "../functions/api/ai/env-guard.js";
const req=h=>new Request("https://"+h+"/api/ai/chat");
test("preview hosts only ever reach staging",()=>{
 assert.equal(aiProject({SUPABASE_URL:STAGING_URL},req("feature-ai-live-chat.memory-lane-photography.pages.dev")),STAGING_URL);
 assert.equal(aiProject({SUPABASE_URL:PRODUCTION_URL,AI_ENV:"production"},req("feature-ai-live-chat.memory-lane-photography.pages.dev")),null);
});
test("production hosts need the production project AND AI_ENV=production",()=>{
 for(const h of ["memorylaneadelaide.com","www.memorylaneadelaide.com","memory-lane-photography.pages.dev"]){
  assert.equal(aiProject({SUPABASE_URL:PRODUCTION_URL+"/",AI_ENV:"production"},req(h)),PRODUCTION_URL);
  assert.equal(aiProject({SUPABASE_URL:PRODUCTION_URL},req(h)),null,"switch off without AI_ENV");
  assert.equal(aiProject({SUPABASE_URL:STAGING_URL,AI_ENV:"production"},req(h)),null,"production host never uses staging");
 }
});
test("unknown hosts stay off",()=>{
 assert.equal(aiProject({SUPABASE_URL:PRODUCTION_URL,AI_ENV:"production"},req("evil.example")),null);
 assert.equal(aiProject({SUPABASE_URL:PRODUCTION_URL,AI_ENV:"production"},req("memorylaneadelaide.com.evil.example")),null);
 assert.equal(aiProject({},req("memorylaneadelaide.com")),null);
});
