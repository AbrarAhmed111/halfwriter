"""The page on which the author compares answers without knowing which version wrote them, and settles what is in doubt."""

import json
import random

PAGE = """<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Which answer is better?</title>
<style>
:root{color-scheme:light dark}body{font:17px/1.55 Georgia,serif;max-width:1000px;margin:0 auto;padding:24px 16px 110px}
h1{font-size:28px}.q{border-top:1px solid #8886;padding:24px 0}.ask{font-weight:bold}.two{display:grid;grid-template-columns:1fr 1fr;gap:16px}
@media(max-width:700px){.two{grid-template-columns:1fr}}.a{background:#8881;border-radius:8px;padding:12px 16px;white-space:pre-wrap}
small{opacity:.75}label{display:inline-block;padding:10px 14px 10px 0}footer{position:fixed;bottom:0;left:0;right:0;padding:12px 16px;background:Canvas;border-top:1px solid #8886}
button{font:inherit;padding:8px 18px}</style>
<h1>Which answer is better?</h1><p>One of each pair comes from the old version and one from the new. Which is which is hidden until you are done.</p>
<main></main><footer><span id="n" aria-live="polite"></span> <button>Save my votes</button> <small>Put votes.json in the folder of this run.</small></footer>
<script>
const DATA=__DATA__,KEY='votes-'+DATA.run,votes=JSON.parse(localStorage.getItem(KEY)||'{}'),main=document.querySelector('main')
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e}
const choose=(id,ask,options)=>{const f=el('fieldset');f.append(el('legend','',ask));for(const [v,t] of options){const l=el('label'),i=el('input');i.type='radio';i.name=id;i.checked=votes[id]===v
i.onchange=()=>{votes[id]=v;localStorage.setItem(KEY,JSON.stringify(votes));count()};l.append(i,' '+t);f.append(l)}return f}
for(const p of DATA.pairs){const s=el('section','q');s.append(el('small','',p.with),el('p','ask',p.ask));const t=el('div','two');t.append(el('div','a',p.a),el('div','a',p.b));s.append(t)
for(const [k,x] of [['voice','Who sounds more like this person, or more like a good editor?'],['depth','Who understands the story better?']])s.append(choose(p.id+':'+k,x,[['a','Left'],['same','No difference'],['b','Right']]));main.append(s)}
if(DATA.doubts.length)main.append(el('h1','','What the judge may have got wrong'))
for(const d of DATA.doubts){const s=el('section','q');s.append(el('small','',d.with),el('p','ask',d.ask),el('div','a',d.answer),choose(d.id,'Is this so? '+d.statement,[['yes','Yes'],['no','No']]));main.append(s)}
const all=DATA.pairs.length*2+DATA.doubts.length,count=()=>document.getElementById('n').textContent=Object.keys(votes).length+' of '+all+' done.'
document.querySelector('button').onclick=()=>{const a=el('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(votes)],{type:'application/json'}));a.download='votes.json';a.click()}
count()
</script></html>"""


def build(run, pairs, doubts):
    """Returns the page, and which side is the new version. The page itself must not say."""
    toss, key, shown = random.SystemRandom(), {}, []
    for pair in pairs:
        new_left = toss.random() < 0.5
        key[pair["id"]] = "a" if new_left else "b"
        shown.append({"id": pair["id"], "with": pair["with"], "ask": pair["ask"], "a": pair["new" if new_left else "old"], "b": pair["old" if new_left else "new"]})
    # Shuffled, because the order would show which version they belong to.
    items = [{k: d[k] for k in ("id", "with", "ask", "answer", "statement")} for d in doubts]
    toss.shuffle(items)
    data = json.dumps({"run": run, "pairs": shown, "doubts": items}, ensure_ascii=False).replace("<", "\\u003c")
    return PAGE.replace("__DATA__", data), key


def count(votes, key):
    result = {}
    for what in ("voice", "depth"):
        mine = [(votes.get(f"{id}:{what}"), side) for id, side in key.items()]
        result[what] = {"new": sum(v == s for v, s in mine), "old": sum(v in ("a", "b") and v != s for v, s in mine),
                        "same": sum(v == "same" for v, _ in mine), "open": sum(v is None for v, _ in mine)}
    return result
