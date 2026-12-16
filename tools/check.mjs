// Static site check: pages, links, version, no gradient, privacy boundary.
import {readFileSync,existsSync} from 'node:fs';
const pages=['index','auction','shield','otc','treasury','credit','governor','wallet','assets','activity','privacy','limit','yield','invoice'];
let fail=0;
for(const p of pages){
 const f=new URL(`../${p}.html`,import.meta.url);
 if(!existsSync(f)){console.log('MISSING',p);fail++;continue}
 const s=readFileSync(f,'utf8');
 for(const need of ['v=26','skip','id="main"','Connect wallet','bottom']){
  if(!s.includes(need)){console.log(p,'missing',need);fail++}
 }
 if(p!=='index'&&!s.includes('privacy-boundary')){console.log(p,'missing privacy-boundary');fail++}
 for(const m of s.matchAll(/href="([a-z]+\.html)"/g)){
  if(!existsSync(new URL('../'+m[1],import.meta.url))){console.log(p,'dead link',m[1]);fail++}
 }
}
const css=readFileSync(new URL('../styles.css',import.meta.url),'utf8');
if(/linear-gradient|radial-gradient/.test(css)){console.log('gradient found');fail++}
console.log(fail?`FAIL ${fail}`:'PASS 14 pages, links, v26, no gradient, privacy boundary');
process.exit(fail?1:0);
