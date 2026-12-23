import hashlib
def patch(f,pairs,sha):
    p="autogen/"+f
    s=open(p,encoding="utf-8").read()
    for o,n in pairs:
        assert s.count(o)==1,(f,o)
        s=s.replace(o,n)
    b=s.encode()
    assert hashlib.sha1(b"blob %d\0"%len(b)+b).hexdigest()==sha,f
    open(p,"wb").write(b)
def a(x):
    return ",".join(k+":"+x+"."+k+"||[]" for k in ("synonyms","antonyms","examples"))
X="synonyms:SA(ST),antonyms:SA(ST),examples:SA(ST)"
patch("core.mjs",[
("timeline:TL});","timeline:TL,"+X+"});"),
("max=12){let n=0;","max=30){let n=0;"),
(" return n}\n"," return n}\nexport const XSCH=SO({...SCH.properties,"+X+"});\n"),
("linkCount(a)>=6||","linkCount(a)>=20||"),
("válassz ki legfeljebb 12 olyan","válassz ki 20–30 olyan"),
('"## Használat", "## Példák", "## Hasonló kifejezések" jellegű','"## Használat" jellegű'),
("facts: legfeljebb 4; infobox:","facts: legfeljebb 4; synonyms: rokon értelmű szavak vagy kifejezések (üres, ha nincs); antonyms: ellentétes jelentésűek (üres, ha nincs); examples: 3 példamondat (forrásjelölés nélkül); a példák, szinonimák és ellentétek ne a sections szövegében legyenek; infobox:"),
('verdict: "ok".\\n\\n${txt}`,SCH);','verdict: "ok".\\n\\n${txt}`,XSCH);'),
("jelöléssel linkeld (legfeljebb 10 helyen);","jelöléssel linkeld (sok helyen, 20–30 linkkel az egész cikkben);"),
("timeline:d.timeline||[],","timeline:d.timeline||[],"+a("d")+","),
("timeline:a.timeline||[]};","timeline:a.timeline||[],"+a("a")+"};"),
('kind="article"}={})','kind="article",onReady=null}={})'),
("  const doc={kind,...x,",'  const xx=kind==="expression"?{'+a("a")+"}:{};\n  const doc={kind,...x,...xx,"),
("const f={...x,facts:a.facts,","const f={...x,...(isX?{"+a("a")+"}:{}),facts:a.facts,"),
("sources:a.sources,facts:a.facts,images}});","sources:a.sources,facts:a.facts,images}});\n  if(onReady)await onReady(id);"),
],"0fd20ac2f52870bf27c2add87d97e1e259e1dca3")
patch("queuelib.mjs",[("noSearchOK,kind});","noSearchOK,kind,onReady:id=>req.ref.update({status:\"done\",resultId:id,resultLang:lang,finishedAt:TS()})});")],"a89f2f7fbf92cd51429701267db6c5adf417bd65")
L='+[["synonyms",v],["antonyms",v],["examples",v]].map(([k])=>v[k]?.length?`<ul class="${k}">${v[k].map(x=>`<li>${rich(x,l)}</li>`).join("")}</ul>`:"").join("")'
M="rich(f,l)}</li>`).join(\"\")}</ul>`:\"\")\n"
patch("sitelib.mjs",[(M,M+" "+L+"\n")],"bbf8041bfa0c11ff4a15977e254c71b1e87ab015")
print("OK")
