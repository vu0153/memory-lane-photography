import test from "node:test";
import assert from "node:assert/strict";
import {modelFields,outputText,isReasoningModel,DEFAULT_MODEL} from "../functions/api/ai/openai-options.js";

test("default model is gpt-6-luna with no reasoning for chat", () => {
 const f=modelFields({}, {role:"chat",maxOutput:320,cacheKey:"k"});
 assert.equal(f.model,DEFAULT_MODEL); assert.equal(f.model,"gpt-6-luna");
 assert.deepEqual(f.reasoning,{effort:"none"}); assert.equal(f.max_output_tokens,320);
 assert.equal(f.store,false); assert.equal(f.prompt_cache_key,"k");
});
test("writer role gets low effort and a bigger token budget", () => {
 const f=modelFields({}, {role:"writer",maxOutput:900});
 assert.deepEqual(f.reasoning,{effort:"low"}); assert.equal(f.max_output_tokens,2400);
});
test("older non-reasoning models get no reasoning field", () => {
 const f=modelFields({}, {model:"gpt-4.1-mini",maxOutput:320});
 assert.equal(f.reasoning,undefined); assert.equal(f.max_output_tokens,320); assert.equal(isReasoningModel("gpt-4.1-mini"),false);
});
test("env effort override is validated", () => {
 assert.deepEqual(modelFields({AI_REASONING_EFFORT:"low"},{role:"chat"}).reasoning,{effort:"low"});
 assert.deepEqual(modelFields({AI_REASONING_EFFORT:"bogus"},{role:"chat"}).reasoning,{effort:"none"});
});
test("outputText returns null on incomplete responses", () => {
 assert.equal(outputText({status:"incomplete",output:[]}),null);
 assert.equal(outputText({status:"completed",output:[{content:[{type:"output_text",text:" hi "}]}]}),"hi");
});
