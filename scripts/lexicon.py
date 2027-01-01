"""Build the beta's local English glossary from a user-supplied ECDICT CSV."""
import csv,json,re,sys
from pathlib import Path
def senses(text,limit):
    """Keep whole definitions and make omissions explicit."""
    result=[]
    for line in text.replace('\\n','\n').splitlines():
        line=line.strip()
        if not line:continue
        if len('\n'.join(result+[line]))>limit:
            if not result:result.append(line[:limit].rsplit(' ',1)[0].rstrip()+ '…')
            else:result.append('…')
            break
        result.append(line)
    return '\n'.join(result)
words={}
for r in csv.DictReader(open(sys.argv[1],encoding='utf8',newline='')):
    word=r['word'].strip().lower()
    if not re.fullmatch(r"[a-z][a-z' -]{0,40}",word):continue
    if not r['translation'] or not (r['tag'] or r['collins'] or r['oxford'] or int(r['frq'] or 0)>0 or int(r['bnc'] or 0)>0 or word in ['entanglement','liquidity','qubit','astrophysics','event horizon','black hole','persistent','take off','in the long run','artificial intelligence']):continue
    words[word]=[r['phonetic'],senses(r['translation'].split('[网络]')[0],480),senses(r['definition'],600)]
for word,row in list(words.items()):
    if not row[1].strip():del words[word]
Path('src/lexicon.json').write_text(json.dumps(words,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print(len(words))
