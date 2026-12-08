import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {STYLE_LIBRARY,STYLE_KEYS,styleEmailLines,styleMenu,styleCards} from "../functions/api/ai/style-library.js";
import {withStyle} from "../functions/api/ai/admin/quotes.js";

test("generated style module matches content/style-library.json",()=>{
 const json=JSON.parse(readFileSync(new URL("../content/style-library.json",import.meta.url)));
 assert.deepEqual(STYLE_LIBRARY,json,"run python3 tools/build-style-library.py");
});
test("every style is complete and uses valid hex colours",()=>{
 assert.equal(STYLE_KEYS.length,new Set(STYLE_KEYS).size);
 for(const s of STYLE_LIBRARY.styles){
  assert.ok(s.name&&s.one_line&&s.light&&s.best_for,s.key);
  assert.ok(s.palette.length>=4&&s.palette.every(c=>/^#[0-9A-F]{6}$/i.test(c.hex)&&c.name),s.key);
  assert.ok(s.dress_code.wear.length&&s.dress_code.avoid.length,s.key);
  assert.ok(s.poses.length>=4&&s.poses.every(p=>p.name&&p.cue),s.key);
  assert.ok(s.editing.look&&s.editing.white_balance,s.key);
  assert.ok(s.references.every(u=>/^https:\/\/(unsplash\.com|www\.pexels\.com)\//.test(u)),s.key);
 }
 assert.equal(styleMenu().length,STYLE_KEYS.length);
});
test("quote email gets the style block before 'How we'll make it work'",()=>{
 const body="Hi Long,\n\nHere's what you're after:\n- Family\n\nHow we'll make it work:\nRelaxed.\n\nIf you're happy with this, just reply.";
 const out=withStyle(body,"golden_hour");
 assert.ok(out.indexOf("Your style:")<out.indexOf("How we'll make it work:"));
 assert.match(out,/- Colour palette: Cream #F3E5C7/);
 assert.match(out,/- What to wear: /);
 assert.equal(withStyle(body,""),body);
 assert.equal(withStyle(body,"nonsense"),body);
 assert.deepEqual(styleEmailLines("nope"),[]);
 assert.doesNotMatch(out,/\$/,"no dollar signs, so the price guard stays exact");
});

test("style cards follow the order styles are named, max 3, ignore unknown", () => {
 assert.deepEqual(styleCards("Try Golden Hour Warm or Natural and Candid").map(c=>c.key),["golden_hour","natural_candid"]);
 assert.deepEqual(styleCards("nothing about styles here"),[]);
 const all=styleCards(STYLE_LIBRARY.styles.map(s=>s.name).join(", "));
 assert.equal(all.length,3);
 for(const c of all){assert.match(c.slug,/^[a-z-]+$/);c.palette.forEach(p=>assert.match(p.hex,/^#[0-9A-F]{6}$/i));assert.ok(c.wear.length<=3&&c.avoid.length<=2);}
});
test("styles.html has a section for every style", async () => {
 const {readFileSync}=await import("node:fs");
 const html=readFileSync(new URL("../styles.html",import.meta.url),"utf8");
 for(const k of STYLE_KEYS)assert.ok(html.includes('id="'+k.replace(/_/g,"-")+'"'),k);
});
