const $=id=>document.getElementById(id);
const bids=[{who:"Bidder A",amt:3900,w:104},{who:"Bidder B",amt:4650,w:76},{who:"Bidder C",amt:4100,w:128}];
let sealed=false,closed=false;
function positive(id,min=0,max=Infinity){
  const el=$(id),v=Number(el.value);
  const ok=el.value.trim()!==""&&Number.isFinite(v)&&v>min&&v<=max;
  el.setAttribute("aria-invalid",ok?"false":"true");
  return ok?v:null;
}
const fmt=v=>v.toLocaleString("en-US",{maximumFractionDigits:6});
const RESERVE=3500; /* hidden in the demo, checked on ciphertext in production */
function renderBids(){
  const row=(b,tag)=>closed&&b.winner
    ?`<li><span class="who">${b.who}</span><span class="win">${fmt(b.amt)} cUSDT — winner, opened</span></li>`
    :`<li><span class="who">${b.who}</span><span class="redact"></span><span class="${tag}">${closed?"Sealed forever":"Sealed"}</span></li>`;
  $("bidList").innerHTML=bids.map(b=>row(b,"sealed-tag")).join("");
  $("heroRows").innerHTML=bids.map(b=>row(b,"tag")).join("")
    +`<li><span class="who">Reserve</span><span class="redact"></span><span class="tag tag-dim">Hidden</span></li>`;
  $("bidderCount").textContent=closed?bids.length+" bidders":bids.length+" sealed";
}
renderBids();
$("sealBid").onclick=()=>{
  if(closed){$("bidOut").textContent="This auction is settled. Reload the page to run it again.";return}
  if(sealed){$("bidOut").textContent="Your bid is already sealed and cannot be edited — that is the point of sealing it.";return}
  const v=positive("bid",0,5000);
  if(v===null){$("bidOut").textContent=Number($("bid").value)>5000?"Bid exceeds the 5,000 cUSDT uniform deposit cap. Lower it to 5,000 or less so the deposit cannot leak your bid.":"Enter a bid above zero, up to the 5,000 cUSDT cap.";return}
  bids.push({who:"You",amt:v});sealed=true;
  $("bid").disabled=true;$("sealBid").disabled=true;$("sealBid").textContent="Bid sealed";
  $("bidOut").textContent="Bid sealed — nobody can read it, including us. The 5,000 cUSDT deposit cap is uniform and does not reveal your bid.";
  renderBids();
};
$("closeAuction").onclick=()=>{
  if(closed)return;closed=true;clearInterval(timer);
  $("countdown").textContent="00:00:00";
  $("livePill").innerHTML="<i></i>Settled";
  const w=bids.reduce((a,b)=>b.amt>a.amt?b:a);
  const tie=bids.filter(b=>b.amt===w.amt).length>1;
  $("sealBid").disabled=true;$("bid").disabled=true;
  $("closeAuction").disabled=true;$("closeAuction").textContent="Auction settled";
  if(w.amt<RESERVE){renderBids();
    $("auctionOut").textContent="No sale: the highest bid stayed below the hidden reserve. Every bid remains sealed and all deposits refund automatically.";
    return}
  w.winner=true;renderBids();
  $("auctionOut").textContent=`Settled: ${w.who} ${w.who==="You"?"win":"wins"} at ${fmt(w.amt)} cUSDT${tie?" (tie broken by earliest sealed bid)":""}. Reserve check passed on ciphertext. Every losing bid stays sealed forever; refunds are automatic.`;
};
$("checkStop").onclick=()=>{
  const s=positive("stop",0,1e7),t=positive("twap",0,1e7),sz=positive("stopSize",0,1e9);
  if(s===null||t===null||sz===null){$("stopOut").textContent="Enter a trigger price, a current TWAP and a sell amount — all above zero, within sane bounds.";return}
  $("twapDisplay").textContent=fmt(t);
  $("stopOut").textContent=t<=s
    ?`Triggered: TWAP crossed your confidential stop. Your sealed sell amount (${fmt(sz)} BNB) opens for execution; the exact threshold never does.`
    :"Armed. TWAP is above your confidential stop — hunters see the TWAP, never your level or size.";
};
$("otcCheck").onclick=()=>{
  const a=positive("otcSize",0,1e12),b=positive("otcQuote",0,1e12),
        lim=positive("otcLimit",0,1e7),pr=positive("otcPrice",0,1e7);
  if(a===null||b===null||lim===null||pr===null){$("otcOut").textContent="Enter both sizes and both prices above zero — empty orders cannot match.";return}
  $("otcOut").textContent=(a===b&&pr<=lim)
    ?"Match found on ciphertext: sizes equal and the counterparty price is within your hidden limit. Neither order was shown to the market; escrow settles both sides."
    :"No match. Neither size nor price was revealed to the other side.";
};
$("capCheck").onclick=()=>{
  const v=positive("prop",0,1e12);
  if(v===null){$("capOut").textContent="Enter a proposal amount above zero, within sane bounds.";return}
  $("capOut").textContent=v<=20000
    ?"Within cap. The contract published one bit; budget and amount stayed encrypted."
    :"Above cap. One bit published; neither number was revealed.";
};
const steps=["Send encrypted bids — amounts never leave ciphertext","Contract evaluates bids with Zama FHE on BSC testnet","Auction closes at the fixed deadline","Only the winning result is opened","Settlement pays the seller, refunds losers automatically","Losing bids remain sealed forever — this is the proof"];
let step=0;
function renderSteps(){
  $("steps").innerHTML=steps.map((s,i)=>`<li class="${i<step?"done":""}">${s}</li>`).join("");
  $("demoProgress").style.width=(step/steps.length*100)+"%";
  $("demoBar").setAttribute("aria-valuenow",step);
  const done=step>=steps.length;
  $("nextStep").disabled=done;
  $("nextStep").textContent=done?"Demo complete":"Next step";
}
renderSteps();
$("nextStep").onclick=()=>{
  if(step>=steps.length)return;
  step++;renderSteps();
  $("demoOut").textContent=step===steps.length
    ?"Demo complete: winner settled, losing bids still unknown to everyone. Restart to run it again."
    :"Step "+step+" of 6 done. Public so far: wallets, timing, deposit cap.";
};
$("resetDemo").onclick=()=>{step=0;renderSteps();$("demoOut").textContent="Public so far: nothing yet. Press next step."};
let connectedAccount=null;
$("connect").onclick=async()=>{
  const btn=$("connect"),out=$("walletOut");
  if(connectedAccount){out.textContent="Connected: "+connectedAccount.slice(0,6)+"…"+connectedAccount.slice(-4)+" on BSC testnet. Disconnect in your wallet to switch accounts.";return}
  if(!window.ethereum){out.textContent="No wallet found in this browser. The judge demo needs no wallet.";return}
  btn.disabled=true;const label=btn.textContent;btn.textContent="Connecting…";
  try{
    const accounts=await window.ethereum.request({method:"eth_requestAccounts"});
    if(!accounts||!accounts[0])throw new Error("no account");
    let chain=await window.ethereum.request({method:"eth_chainId"});
    if(chain!=="0x61"){
      try{await window.ethereum.request({method:"wallet_switchEthereumChain",params:[{chainId:"0x61"}]});
          chain=await window.ethereum.request({method:"eth_chainId"})}
      catch(e){/* reported below */}
    }
    connectedAccount=accounts[0];
    btn.textContent=accounts[0].slice(0,6)+"…"+accounts[0].slice(-4);
    out.textContent=chain==="0x61"?"Connected on BSC testnet."
      :"Wallet connected, but not on BSC testnet (chain 97). Switch network in your wallet to use the testnet contract.";
  }catch(e){
    btn.textContent=label;
    out.textContent="Connection rejected — nothing was sent, your inputs are kept.";
  }finally{btn.disabled=false}
};
if(window.ethereum&&window.ethereum.on){
  window.ethereum.on("accountsChanged",accs=>{
    connectedAccount=accs&&accs[0]?accs[0]:null;
    $("connect").textContent=connectedAccount?connectedAccount.slice(0,6)+"…"+connectedAccount.slice(-4):"Connect wallet";
    $("walletOut").textContent=connectedAccount?"Account switched in wallet.":"Wallet disconnected.";
  });
  window.ethereum.on("chainChanged",chain=>{
    if(connectedAccount)$("walletOut").textContent=chain==="0x61"?"Connected on BSC testnet."
      :"Network changed away from BSC testnet (chain 97). Switch back to use the testnet contract.";
  });
}
/* Live BNB chart: real Binance public klines, TWAP = mean of 48 hourly closes */
let liveTwap=null;
async function loadChart(){
  try{
    let closes,src="live · Binance";
    try{
      const r=await fetch("https://data-api.binance.vision/api/v3/klines?symbol=BNBUSDT&interval=1h&limit=48");
      if(!r.ok)throw new Error(r.status);
      closes=(await r.json()).map(c=>Number(c[4]));
    }catch(e){
      const r=await fetch("https://api.coingecko.com/api/v3/coins/binancecoin/market_chart?vs_currency=usd&days=2");
      if(!r.ok)throw new Error(r.status);
      closes=(await r.json()).prices.slice(-48).map(p=>p[1]);src="live · CoinGecko";
    }
    const last=closes[closes.length-1];
    liveTwap=closes.reduce((a,b)=>a+b,0)/closes.length;
    const min=Math.min(...closes),max=Math.max(...closes),pad=(max-min)*0.12||1;
    const pts=closes.map((v,i)=>`${(i/(closes.length-1)*540+10).toFixed(1)},${(185-(v-min+pad)/(max-min+2*pad)*165).toFixed(1)}`).join(" ");
    $("chartLine").setAttribute("points",pts);
    const dot=$("chartDot"),lp=pts.split(" ").pop().split(",");
    dot.setAttribute("cx",lp[0]);dot.setAttribute("cy",lp[1]);
    const chg=(last/closes[0]-1)*100;
    $("twapDisplay").textContent=last.toFixed(2);
    $("chartSrc").textContent=src;
    $("chartMeta").textContent=`48h ${chg>=0?"+":""}${chg.toFixed(2)}% · TWAP ${liveTwap.toFixed(2)} · updated ${new Date().toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}`;
    if(!$("twap").dataset.touched)$("twap").value=liveTwap.toFixed(2);
    if(!$("stop").dataset.touched)$("stop").value=(last*0.95).toFixed(2);
  }catch(e){
    $("chartSrc").textContent="live feed unavailable";
    $("chartMeta").textContent="Could not reach Binance public API — enter TWAP manually.";
  }
}
loadChart();setInterval(loadChart,60000);
$("twap").addEventListener("input",e=>{e.target.dataset.touched=1;
  const v=Number($("twap").value);
  $("twapDisplay").textContent=Number.isFinite(v)&&v>0?fmt(v):"—";
});
$("stop").addEventListener("input",e=>e.target.dataset.touched=1);
/* Enter in a field runs that module's action */
[["bid","sealBid"],["stop","checkStop"],["twap","checkStop"],["stopSize","checkStop"],["otcSize","otcCheck"],["otcQuote","otcCheck"],["otcLimit","otcCheck"],["otcPrice","otcCheck"],["prop","capCheck"]]
.forEach(([input,button])=>$(input).addEventListener("keydown",e=>{
  if(e.key==="Enter"){e.preventDefault();$(button).click()}
}));
/* countdown to a fixed demo close, purely presentational */
let remain=4*3600+12*60+38;
const timer=setInterval(()=>{
  remain=Math.max(0,remain-1);
  const h=String(Math.floor(remain/3600)).padStart(2,"0"),
        m=String(Math.floor(remain%3600/60)).padStart(2,"0"),
        s=String(remain%60).padStart(2,"0");
  const el=$("countdown");if(el)el.textContent=`${h}:${m}:${s}`;
  if(remain===0){clearInterval(timer);const pill=$("livePill");if(pill)pill.innerHTML="<i></i>Closed"}
},1000);
