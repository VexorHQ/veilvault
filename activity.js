const $=id=>document.getElementById(id);
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k)||JSON.stringify(d))}catch(e){return d}};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let items=load("vv-activity",[]),alerts=load("vv-alerts",[]),px=null;
function render(){const q=($("q").value||"").toLowerCase();const f=items.filter(x=>(x.desk+" "+x.text).toLowerCase().includes(q));
$("list").innerHTML=f.map(x=>`<li><b>${esc(x.desk)}</b> <span>${esc(x.text)}</span> <em>${esc(new Date(x.at).toLocaleString())}</em></li>`).join("");
$("empty").style.display=f.length?"none":"";$("empty").textContent=items.length?"No receipts match that search.":"No receipts yet. Seal a bid or run a desk on the Trade page, then come back.";}
function renderAlerts(){$("alerts").innerHTML=alerts.map((a,i)=>`<li><b>BNB ${esc(a.dir)} ${esc(a.px)}</b> <span>${a.hit?"Triggered":"Armed"}</span> <button type="button" class="btn btn-ghost" data-i="${i}">Delete</button></li>`).join("");
document.querySelectorAll("#alerts button").forEach(b=>b.onclick=()=>{alerts.splice(+b.dataset.i,1);save();renderAlerts()});}
const save=()=>{localStorage.setItem("vv-alerts",JSON.stringify(alerts));localStorage.setItem("vv-activity",JSON.stringify(items))};
$("q").oninput=render;
$("clearBtn").onclick=()=>{items=[];save();render()};
$("exportBtn").onclick=()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(items,null,2)],{type:"application/json"}));a.download="veilvault-activity.json";a.click()};
$("addAlert").onclick=()=>{const v=parseFloat($("alertPx").value);if(!(v>0)){$("alertOut").textContent="Enter a price above zero.";return}
alerts.push({dir:$("dir").value,px:v,hit:false});save();renderAlerts();$("alertOut").textContent="Alert armed in this browser."};
async function tick(){try{const r=await fetch("https://data-api.binance.vision/api/v3/ticker/price?symbol=BNBUSDT");const j=await r.json();px=parseFloat(j.price);
$("bnbPrice").classList.remove("feed-off");$("bnbPrice").textContent="$"+px.toFixed(2);
let changed=false;alerts.forEach(a=>{if(!a.hit&&((a.dir==="below"&&px<a.px)||(a.dir==="above"&&px>a.px))){a.hit=true;changed=true;$("alertOut").textContent=`Alert triggered: BNB ${a.dir} ${a.px}, now $${px.toFixed(2)}.`}});
if(changed){save();renderAlerts()}}catch(e){$("bnbPrice").classList.add("feed-off");$("bnbPrice").textContent="Feed unavailable"}}
$("connect").onclick=async()=>{if(!window.ethereum){$("walletOut").textContent="No wallet found in this browser.";return}
try{const a=await ethereum.request({method:"eth_requestAccounts"});$("walletOut").textContent=a[0]?"Connected "+a[0].slice(0,6)+"…"+a[0].slice(-4):""}catch(e){$("walletOut").textContent="Connection rejected."}};
render();renderAlerts();tick();setInterval(tick,15000);
