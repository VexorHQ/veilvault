const $=id=>document.getElementById(id);
const isAddr=a=>typeof a==="string"&&/^0x[0-9a-fA-F]{40}$/.test(a);
const esc=v=>String(v??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
/* amount padding: standard buckets so outside observers see the bucket only */
const BUCKETS=[100,500,1000,2500,5000,10000,25000,50000,100000];
$("padBtn").onclick=()=>{const v=Number($("padAmt").value);
 if(!Number.isFinite(v)||v<=0||v>1e7){$("padOut").textContent="Enter an amount above zero, within sane bounds.";$("padAmt").setAttribute("aria-invalid","true");return}
 $("padAmt").setAttribute("aria-invalid","false");
 const b=BUCKETS.find(x=>v<=x);
 if(!b){$("padOut").textContent="Above the largest standard bucket (100,000). Split it, or it stands out.";return}
 const lo=BUCKETS[BUCKETS.indexOf(b)-1]||0;
 $("padOut").textContent=`Sealed in the ${b.toLocaleString()} cUSDT bucket. An observer learns only: more than ${lo.toLocaleString()}, at most ${b.toLocaleString()}. The exact amount stays ciphertext.`;};
$("padAmt").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();$("padBtn").click()}});
/* batch timing: fixed 60s windows aligned to the clock */
const queue=[];
function nextBatch(now){return Math.ceil((now+1)/60000)*60000}
function renderBatch(){const now=Date.now(),nb=nextBatch(now);
 $("batchCount").textContent=Math.max(0,Math.ceil((nb-now)/1000))+"s";
 let released=false;
 queue.forEach(q=>{if(!q.done&&q.release<=now){q.done=true;released=true}});
 $("batchList").innerHTML=queue.map(q=>`<li><b>${esc(q.desk)}</b> <span>${q.done?"released with its batch":"queued, waiting for batch"}</span> <em>batch ${esc(new Date(q.release).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}))}</em></li>`).join("");
 if(released)$("batchOut").textContent="Batch released together — individual click times are not visible.";}
$("queueBtn").onclick=()=>{const desk=$("batchDesk").value;
 if(queue.some(q=>q.desk===desk&&!q.done)){$("batchOut").textContent="That action is already queued for the next batch.";return}
 queue.push({desk,release:nextBatch(Date.now()),done:false});
 $("batchOut").textContent=`${desk} queued. It releases with everyone else in the next batch window.`;
 renderBatch();};
renderBatch();setInterval(renderBatch,1000);
/* metadata scrubber: day-coarsened timestamps, amount-like numbers stripped */
$("scrubBtn").onclick=()=>{let items=[];try{const v=JSON.parse(localStorage.getItem("vv-activity")||"[]");items=Array.isArray(v)?v:[]}catch(e){}
 const scrubbed=items.filter(x=>x&&typeof x==="object").map(x=>({
  desk:String(x.desk||"").slice(0,40),
  text:String(x.text||"").replace(/\d[\d,.]*/g,"[sealed]").slice(0,200),
  day:Number.isFinite(+x.at)?new Date(+x.at).toISOString().slice(0,10):"unknown"}));
 const url=URL.createObjectURL(new Blob([JSON.stringify(scrubbed,null,2)],{type:"application/json"}));
 const a=document.createElement("a");a.href=url;a.download="veilvault-receipts-scrubbed.json";a.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
 $("scrubOut").textContent=scrubbed.length?`Exported ${scrubbed.length} scrubbed receipts: day only, no amounts.`:"No local receipts yet — nothing to export.";};
/* connect: same behaviour as other pages, chain 97 switch/add, no tx sent */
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
