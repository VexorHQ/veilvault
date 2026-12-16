const $=id=>document.getElementById(id);
const isAddr=a=>typeof a==="string"&&/^0x[0-9a-fA-F]{40}$/.test(a);
const load=(k)=>{try{const v=JSON.parse(localStorage.getItem(k)||"[]");return Array.isArray(v)?v:[]}catch(e){return[]}};
const esc=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
/* sanitise stored data: a corrupt/foreign entry must never crash the page */
let items=load("vv-activity").filter(x=>x&&typeof x==="object"&&typeof x.desk==="string"&&typeof x.text==="string")
  .slice(0,100).map(x=>({desk:x.desk.slice(0,40),text:"Sealed action recorded",at:Number.isFinite(+x.at)?+x.at:Date.now()}));
let alerts=load("vv-alerts").filter(a=>a&&typeof a==="object"&&(a.dir==="below"||a.dir==="above")&&Number.isFinite(+a.px)&&+a.px>0)
  .slice(0,50).map(a=>({dir:a.dir,px:+a.px,hit:!!a.hit}));
let px=null;
const save=()=>{try{localStorage.setItem("vv-alerts",JSON.stringify(alerts));localStorage.setItem("vv-activity",JSON.stringify(items))}catch(e){}};
function render(){const q=($("q").value||"").toLowerCase();
 const f=items.filter(x=>(x.desk+" "+x.text).toLowerCase().includes(q));
 $("list").innerHTML=f.map(x=>`<li><b>${esc(x.desk)}</b> <span>${esc(x.text)}</span> <em>${esc(new Date(x.at).toLocaleString([],{dateStyle:"medium",timeStyle:"short"}))}</em></li>`).join("");
 $("empty").style.display=f.length?"none":"";
 $("empty").textContent=items.length?"No receipts match that search.":"No receipts yet. Seal a bid or run a desk on the Trade page, then come back.";}
function renderAlerts(){$("alerts").innerHTML=alerts.map((a,i)=>`<li><b>BNB ${esc(a.dir)} ${esc(a.px)}</b> <span>${a.hit?"Triggered":"Armed"}</span> <button type="button" class="btn btn-ghost" data-i="${i}">Delete</button></li>`).join("");
 document.querySelectorAll("#alerts button").forEach(b=>b.onclick=()=>{alerts.splice(+b.dataset.i,1);save();renderAlerts()});}
$("q").oninput=render;
$("clearBtn").onclick=()=>{items=[];save();render();$("alertOut").textContent="Local receipts cleared."};
$("exportBtn").onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(items,null,2)],{type:"application/json"}));
 const a=document.createElement("a");a.href=url;a.download="veilvault-activity.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
$("addAlert").onclick=()=>{const v=Number($("alertPx").value);
 if(!Number.isFinite(v)||v<=0||v>1e7){$("alertOut").textContent="Enter a price above zero, within sane bounds.";$("alertPx").setAttribute("aria-invalid","true");return}
 $("alertPx").setAttribute("aria-invalid","false");
 const dir=$("dir").value==="above"?"above":"below";
 if(alerts.some(a=>a.dir===dir&&a.px===v&&!a.hit)){$("alertOut").textContent="That alert is already armed.";return}
 if(alerts.length>=50){$("alertOut").textContent="Alert limit reached (50). Delete one first.";return}
 alerts.push({dir,px:v,hit:false});save();renderAlerts();$("alertOut").textContent=`Alert armed: BNB ${dir} $${v.toFixed(2)}.`};
$("alertPx").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();$("addAlert").click()}});
async function tick(){try{const r=await fetch("https://data-api.binance.vision/api/v3/ticker/price?symbol=BNBUSDT");
 if(!r.ok)throw new Error(r.status);const j=await r.json();px=Number(j.price);
 if(!Number.isFinite(px)||px<=0)throw new Error("price");
 $("bnbPrice").classList.remove("feed-off");$("bnbPrice").textContent="$"+px.toFixed(2);
 let changed=false;alerts.forEach(a=>{if(!a.hit&&((a.dir==="below"&&px<a.px)||(a.dir==="above"&&px>a.px))){a.hit=true;changed=true;$("alertOut").textContent=`Alert triggered: BNB ${a.dir} ${a.px}, now $${px.toFixed(2)}.`}});
 if(changed){save();renderAlerts()}}catch(e){$("bnbPrice").classList.add("feed-off");$("bnbPrice").textContent="Feed unavailable"}}
let connectedAccount=null;
$("connect").onclick=async()=>{const btn=$("connect");
 if(connectedAccount){$("walletOut").textContent="Connected: "+connectedAccount.slice(0,6)+"…"+connectedAccount.slice(-4)+" on BSC testnet.";return}
 if(!window.ethereum){$("walletOut").textContent="No wallet found in this browser.";return}
 btn.disabled=true;const label=btn.textContent;btn.textContent="Connecting…";
 try{const a=await window.ethereum.request({method:"eth_requestAccounts"});
  if(!a||!isAddr(a[0]))throw new Error("no account");
  let chain=await window.ethereum.request({method:"eth_chainId"});
  if(chain!=="0x61"){try{await window.ethereum.request({method:"wallet_switchEthereumChain",params:[{chainId:"0x61"}]});chain=await window.ethereum.request({method:"eth_chainId"})}
   catch(e){if(e&&e.code===4902){try{await window.ethereum.request({method:"wallet_addEthereumChain",params:[{chainId:"0x61",chainName:"BNB Smart Chain Testnet",nativeCurrency:{name:"tBNB",symbol:"tBNB",decimals:18},rpcUrls:["https://data-seed-prebsc-1-s1.bnbchain.org:8545"],blockExplorerUrls:["https://testnet.bscscan.com"]}]});chain=await window.ethereum.request({method:"eth_chainId"})}catch(_){}}}}
  connectedAccount=a[0];btn.textContent=a[0].slice(0,6)+"…"+a[0].slice(-4);
  $("walletOut").textContent=chain==="0x61"?"Connected on BSC testnet.":"Connected, but not on BSC testnet (chain 97). Switch network in your wallet.";
 }catch(e){btn.textContent=label;$("walletOut").textContent="Connection rejected — nothing was sent."}
 finally{btn.disabled=false}};
if(window.ethereum&&window.ethereum.on){
 window.ethereum.on("accountsChanged",accs=>{connectedAccount=accs&&isAddr(accs[0])?accs[0]:null;
  $("connect").textContent=connectedAccount?connectedAccount.slice(0,6)+"…"+connectedAccount.slice(-4):"Connect wallet";
  $("walletOut").textContent=connectedAccount?"Account switched in wallet.":"Wallet disconnected."});
 window.ethereum.on("chainChanged",chain=>{if(connectedAccount)$("walletOut").textContent=chain==="0x61"?"Connected on BSC testnet.":"Network changed away from BSC testnet (chain 97)."});
}
render();renderAlerts();tick();setInterval(tick,15000);
