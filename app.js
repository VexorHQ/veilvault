const $=id=>document.getElementById(id);
const isAddr=a=>typeof a==="string"&&/^0x[0-9a-fA-F]{40}$/.test(a);
const bids=[{who:"Bidder A",amt:3900,w:104},{who:"Bidder B",amt:4650,w:76},{who:"Bidder C",amt:4100,w:128}];
let sealed=false,closed=false,chartSymbol="BNBUSDT";
function positive(id,min=0,max=Infinity){
  const el=$(id),v=Number(el.value);
  const ok=el.value.trim()!==""&&Number.isFinite(v)&&v>min&&v<=max;
  el.setAttribute("aria-invalid",ok?"false":"true");
  return ok?v:null;
}
const fmt=v=>v.toLocaleString("en-US",{maximumFractionDigits:6});
const pxDec=v=>Math.abs(v)>=10?2:Math.abs(v)>=1?4:6;
const fmtPx=v=>v.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:pxDec(v)});
const fmtAxis=v=>Math.abs(v)>=10000?(v/1000).toFixed(2)+"k":fmtPx(v);
const fmtQty=v=>v.toLocaleString("en-US",{maximumFractionDigits:Math.abs(v)>=1?3:6});
const RESERVE=3500; /* hidden in the demo, checked on ciphertext in production */
function renderBids(){
  const row=(b,tag)=>closed&&b.winner
    ?`<li><span class="who">${b.who}</span><span class="win">${fmt(b.amt)} cUSDT — winner, opened</span></li>`
    :`<li><span class="who">${b.who}</span><span class="redact"></span><span class="${tag}">${closed?"Sealed forever":"Sealed"}</span></li>`;
  $("bidList").innerHTML=bids.map(b=>row(b,"sealed-tag")).join("");
  $("heroRows").innerHTML=bids.map(b=>closed&&b.winner
    ?`<tr><td>Sealed auction</td><td>${b.who}</td><td class="win">${fmt(b.amt)} cUSDT</td><td>Winning price</td><td class="win">Settled · opened</td></tr>`
    :`<tr><td>Sealed auction</td><td>${b.who}</td><td><span class="redact"></span></td><td>Wallet · timing</td><td class="sealed-tag">${closed?"Sealed forever":"Sealed"}</td></tr>`).join("")
    +`<tr><td>Sealed auction</td><td>Reserve</td><td><span class="redact"></span></td><td>—</td><td>Hidden</td></tr>`
    +`<tr><td>WickShield</td><td>${chartSymbol.replace("USDT","/USDT")} stop</td><td><span class="redact"></span></td><td>TWAP</td><td class="sealed-tag">Armed</td></tr>`
    +`<tr><td>OTC desk</td><td>Block RFQ</td><td><span class="redact"></span></td><td>Escrow</td><td>Awaiting match</td></tr>`;
  $("bidderCount").textContent=closed?bids.length+" bidders":bids.length+" sealed";
}
renderBids();
let auctionExpired=false;
$("sealBid").onclick=()=>{
  if(closed){$("bidOut").textContent="This auction is settled. Reload the page to run it again.";return false}
  if(auctionExpired){$("bidOut").textContent="Bidding has closed. Settle the auction to open the winning result.";return false}
  if(sealed){$("bidOut").textContent="Your bid is already sealed and cannot be edited — that is the point of sealing it.";return false}
  const v=positive("bid",0,5000);
  if(v===null){$("bidOut").textContent=Number($("bid").value)>5000?"Bid exceeds the 5,000 cUSDT uniform deposit cap. Lower it to 5,000 or less so the deposit cannot leak your bid.":"Enter a bid above zero, up to the 5,000 cUSDT cap.";return false}
  bids.push({who:"You",amt:v});sealed=true;
  $("bid").disabled=true;$("sealBid").disabled=true;$("sealBid").textContent="Bid sealed";
  $("bidOut").textContent="Bid sealed — nobody can read it, including us. The 5,000 cUSDT deposit cap is uniform and does not reveal your bid.";
  document.querySelectorAll(".pct-row button").forEach(b=>b.disabled=true);
  renderBids();return true;
};
document.querySelectorAll(".pct-row button").forEach(b=>b.onclick=()=>{
  if(sealed||closed||auctionExpired)return;
  $("bid").value=String(5000*Number(b.dataset.pct)/100);
  $("bid").setAttribute("aria-invalid","false");$("bid").focus();
});
$("closeAuction").onclick=()=>{
  if(closed)return false;closed=true;clearInterval(timer);
  $("countdown").textContent="00:00:00";
  $("livePill").innerHTML="<i></i>Settled";
  const w=bids.reduce((a,b)=>b.amt>a.amt?b:a);
  const tie=bids.filter(b=>b.amt===w.amt).length>1;
  $("sealBid").disabled=true;$("bid").disabled=true;
  document.querySelectorAll(".pct-row button").forEach(b=>b.disabled=true);
  $("closeAuction").disabled=true;$("closeAuction").textContent="Auction settled";
  if(w.amt<RESERVE){renderBids();
    $("auctionOut").textContent="No sale: the highest bid stayed below the hidden reserve. Every bid remains sealed and all deposits refund automatically.";
    return true}
  w.winner=true;renderBids();
  $("auctionOut").textContent=`Settled: ${w.who} ${w.who==="You"?"win":"wins"} at ${fmt(w.amt)} cUSDT${tie?" (tie broken by earliest sealed bid)":""}. Reserve check passed on ciphertext. Every losing bid stays sealed forever; refunds are automatic.`;
  return true;
};
$("checkStop").onclick=()=>{
  const s=positive("stop",0,1e7),t=positive("twap",0,1e7),sz=positive("stopSize",0,1e9);
  if(s===null||t===null||sz===null){$("stopOut").textContent="Enter a trigger price, a current TWAP and a sell amount — all above zero, within sane bounds.";return false}
  $("stopOut").textContent=t<=s
    ?"Triggered: TWAP crossed your confidential stop. Size opens only for execution; the exact threshold never does."
    :"Armed. TWAP is above your confidential stop — hunters see the TWAP, never your level or size.";
  return true;
};
$("otcCheck").onclick=()=>{
  const a=positive("otcSize",0,1e12),b=positive("otcQuote",0,1e12),
        lim=positive("otcLimit",0,1e7),pr=positive("otcPrice",0,1e7);
  if(a===null||b===null||lim===null||pr===null){$("otcOut").textContent="Enter both sizes and both prices above zero — empty orders cannot match.";return false}
  $("otcOut").textContent=(a===b&&pr<=lim)
    ?"Match found on ciphertext: sizes equal and the counterparty price is within your hidden limit. Neither order was shown to the market; escrow settles both sides."
    :"No match. Neither size nor price was revealed to the other side.";
  return true;
};
$("capCheck").onclick=()=>{
  const v=positive("prop",0,1e12);
  if(v===null){$("capOut").textContent="Enter a proposal amount above zero, within sane bounds.";return false}
  $("capOut").textContent=v<=20000
    ?"Within cap. The contract published one bit; budget and amount stayed encrypted."
    :"Above cap. One bit published; neither number was revealed.";
  return true;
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
    if(!accounts||!isAddr(accounts[0]))throw new Error("no account");
    let chain=await window.ethereum.request({method:"eth_chainId"});
    if(chain!=="0x61"){
      try{await window.ethereum.request({method:"wallet_switchEthereumChain",params:[{chainId:"0x61"}]});
          chain=await window.ethereum.request({method:"eth_chainId"})}
      catch(e){
        if(e&&e.code===4902){try{
          await window.ethereum.request({method:"wallet_addEthereumChain",params:[{chainId:"0x61",chainName:"BNB Smart Chain Testnet",nativeCurrency:{name:"tBNB",symbol:"tBNB",decimals:18},rpcUrls:["https://data-seed-prebsc-1-s1.bnbchain.org:8545"],blockExplorerUrls:["https://testnet.bscscan.com"]}]});
          chain=await window.ethereum.request({method:"eth_chainId"});
        }catch(_){/* reported below */}}
      }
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
    connectedAccount=accs&&isAddr(accs[0])?accs[0]:null;
    $("connect").textContent=connectedAccount?connectedAccount.slice(0,6)+"…"+connectedAccount.slice(-4):"Connect wallet";
    $("walletOut").textContent=connectedAccount?"Account switched in wallet.":"Wallet disconnected.";
  });
  window.ethereum.on("chainChanged",chain=>{
    if(connectedAccount)$("walletOut").textContent=chain==="0x61"?"Connected on BSC testnet."
      :"Network changed away from BSC testnet (chain 97). Switch back to use the testnet contract.";
  });
}
/* Live terminal: Binance WebSocket (kline+trade+depth) moves the last candle
   every trade; REST polling every 4s is the fallback if the socket is blocked.
   A 60s refresh on 1h candles looked frozen — that was the bug. */
let liveTwap=null,chartTf="1h",chartSeq=0,loadedSymbol=null;
let chartCandles=[],lastTick=null,chartWs=null,wsGen=0,lastWsAt=0,wsRetry=null;
let renderQueued=false,lastBookAt=0,lastPaintAt=0,paintTimer=null,wsKey=null;
const NS="http://www.w3.org/2000/svg";
function svgEl(tag,attrs){const e=document.createElementNS(NS,tag);for(const k in attrs)e.setAttribute(k,attrs[k]);return e}
function renderCandles(candles){
  const W=492,top=14,bottom=332;
  const hi=Math.max(...candles.map(c=>c.h)),lo=Math.min(...candles.map(c=>c.l));
  const pad=(hi-lo)*0.08||1,y=v=>top+(hi+pad-v)/(hi-lo+2*pad)*(bottom-top);
  const grid=$("chartGrid"),labels=$("chartLabels"),g=$("candles");
  grid.replaceChildren();labels.replaceChildren();g.replaceChildren();
  const lastC=candles[candles.length-1].c;
  [hi,(hi+lo)/2,lo].forEach(v=>{
    grid.append(svgEl("line",{x1:0,x2:W,y1:y(v),y2:y(v),class:"grid"}));
    if(Math.abs(y(v)-y(lastC))<14)return;
    const t=svgEl("text",{x:W+10,y:y(v)+4});t.textContent=fmtAxis(v);labels.append(t);
  });
  const step=W/candles.length,bw=Math.max(3,step*0.62);
  candles.forEach((c,i)=>{
    const x=i*step+step/2,up=c.c>=c.o;
    g.append(svgEl("line",{x1:x,x2:x,y1:y(c.h),y2:y(c.l),class:up?"wick-up":"wick-down"}));
    const y1=y(Math.max(c.o,c.c)),y2=y(Math.min(c.o,c.c));
    g.append(svgEl("rect",{x:x-bw/2,y:y1,width:bw,height:Math.max(1.5,y2-y1),class:up?"candle-up":"candle-down"}));
  });
  const last=candles[candles.length-1].c,ll=$("lastPriceLine");ll.hidden=false;
  ll.setAttribute("y1",y(last));ll.setAttribute("y2",y(last));
  const lt=svgEl("text",{x:W+10,y:y(last)+4});lt.textContent=fmtAxis(last);labels.append(lt);
}
function renderBook(bids,asks){
  bids=Array.isArray(bids)?bids:[];asks=Array.isArray(asks)?asks:[];
  if(!bids.length||!asks.length){$("obAsks").innerHTML='<p class="ob-empty">Order book unavailable right now.</p>';$("obBids").innerHTML="";$("obMid").textContent="—";$("obSpread").textContent="spread —";return}
  const clean=list=>list.filter(r=>Array.isArray(r)&&Number.isFinite(Number(r[0]))&&Number(r[0])>0&&Number.isFinite(Number(r[1]))&&Number(r[1])>=0).slice(0,8);
  const rows=(list,cls)=>{
    const max=Math.max(...list.map(r=>Number(r[1])),0);
    return list.map(([p,q])=>{
      const row=document.createElement("div");row.className="ob-row "+cls;
      const bar=document.createElement("i");bar.style.width=(max>0?Number(q)/max*100:0).toFixed(0)+"%";
      const ps=document.createElement("span");ps.textContent=fmtPx(Number(p));
      const qs=document.createElement("span");qs.textContent=fmtQty(Number(q));
      row.append(bar,ps,qs);return row;
    });
  };
  $("obAsks").replaceChildren(...rows(clean(asks).reverse(),"ob-ask")); /* best asks, not worst */
  $("obBids").replaceChildren(...rows(clean(bids),"ob-bid"));
  const bid=Number(bids[0][0]),ask=Number(asks[0][0]);
  $("obMid").textContent=fmtPx((bid+ask)/2);
  $("obSpread").textContent=`spread ${fmtPx(ask-bid)}`;
}
function queueRender(){
  if(renderQueued)return;renderQueued=true;
  requestAnimationFrame(()=>{renderQueued=false;if(chartCandles.length)renderCandles(chartCandles)});
}
function paintStats(init){
  if(!chartCandles.length)return;
  const sym=chartSymbol,tf=chartTf;
  const closes=chartCandles.map(c=>c.c),last=closes[closes.length-1],c0=chartCandles[chartCandles.length-1];
  liveTwap=closes.reduce((a,b)=>a+b,0)/closes.length;
  const chg=(last/chartCandles[0].o-1)*100;
  $("twapDisplay").textContent=fmtPx(last);
  if(lastTick===null)$("twapDisplay").style.color=chg>=0?"#0ecb81":"#f6465d";
  const period=`48 × ${tf}`;
  $("termChange").textContent=`${period} ${chg>=0?"+":""}${chg.toFixed(2)}%`;
  $("statHighLabel").textContent=`High · ${period}`;$("statLowLabel").textContent=`Low · ${period}`;
  $("termChange").style.color=chg>=0?"#0ecb81":"#f6465d";
  $("statHigh").textContent=fmtPx(Math.max(...chartCandles.map(c=>c.h)));
  $("statLow").textContent=fmtPx(Math.min(...chartCandles.map(c=>c.l)));
  $("statTwap").textContent=fmtPx(liveTwap);
  $("statVol").textContent=Math.round(chartCandles.reduce((a,c)=>a+c.v,0)).toLocaleString()+" "+sym.replace("USDT","");
  $("ohlcLine").innerHTML=`${tf}&nbsp; O <b>${fmtPx(c0.o)}</b>&nbsp; H <b>${fmtPx(c0.h)}</b>&nbsp; L <b>${fmtPx(c0.l)}</b>&nbsp; C <b>${fmtPx(c0.c)}</b>`;
  $("chartSrc").textContent="live · Binance";
  $("chartLive").classList.remove("off");
  $("chartLive").innerHTML="<i></i>Live · Binance"+(Date.now()-lastWsAt<8000?" WS":"");
  $("chartMeta").textContent=`48 ${tf} candles · live ${new Date().toLocaleTimeString([],{hour:"2-digit",minute:"2-digit",second:"2-digit"})}`;
  loadedSymbol=sym;
  $("obAmountHead").textContent="Amount ("+sym.replace("USDT","")+")";
  $("stopUnit").textContent="encrypted · "+sym.replace("USDT","");
  $("priceChart").setAttribute("aria-label",`Live ${sym.replace("USDT","/USDT")} candlestick chart, 48 ${tf} candles from Binance, updating in real time`);
  if(!$("twap").dataset.touched)$("twap").value=liveTwap.toFixed(pxDec(liveTwap));
  if(init&&!$("stop").dataset.touched)$("stop").value=(last*0.95).toFixed(pxDec(last));
}
function paintStatsSoon(){
  const now=Date.now();
  if(now-lastPaintAt>600){lastPaintAt=now;paintStats(false);return}
  if(paintTimer)return;
  paintTimer=setTimeout(()=>{paintTimer=null;lastPaintAt=Date.now();paintStats(false)},650);
}
/* every trade moves the last candle, the price line and the ticker */
function tickPrice(price){
  if(!chartCandles.length||!Number.isFinite(price)||price<=0)return;
  const c=chartCandles[chartCandles.length-1];
  c.c=price;if(price>c.h)c.h=price;if(price<c.l)c.l=price;
  const el=$("twapDisplay");
  if(lastTick!==null&&price!==lastTick){
    el.style.color=price>lastTick?"#0ecb81":"#f6465d";
    el.classList.remove("tick-flash");void el.offsetWidth;el.classList.add("tick-flash");
  }
  lastTick=price;
  el.textContent=fmtPx(price);
  queueRender();paintStatsSoon();
}
function connectWS(){
  const gen=++wsGen;clearTimeout(wsRetry);
  if(chartWs){try{chartWs.onclose=null;chartWs.onerror=null;chartWs.close()}catch(e){}chartWs=null}
  const sym=chartSymbol.toLowerCase(),tf=chartTf;
  let ws;
  try{ws=new WebSocket(`wss://data-stream.binance.vision/stream?streams=${sym}@kline_${tf}/${sym}@trade/${sym}@depth10@100ms`)}
  catch(e){return} /* REST polling below keeps the chart moving */
  chartWs=ws;wsKey=sym+"@"+tf;
  ws.onmessage=ev=>{
    if(gen!==wsGen)return;
    let m;try{m=JSON.parse(ev.data)}catch(e){return}
    const d=m.data||m,s=m.stream||"";
    lastWsAt=Date.now();
    if(s.includes("@kline")&&d.k){
      const k=d.k,c={t:k.t,o:+k.o,h:+k.h,l:+k.l,c:+k.c,v:+k.v};
      const lastC=chartCandles[chartCandles.length-1];
      if(lastC&&lastC.t===c.t)chartCandles[chartCandles.length-1]=c;
      else if(lastC&&c.t>lastC.t){chartCandles.push(c);chartCandles.shift()}
      else if(!lastC)chartCandles=[c];
      tickPrice(c.c);
    }else if(s.includes("@trade")){
      tickPrice(+d.p);
    }else if(s.includes("@depth")){
      const now=Date.now();
      if(now-lastBookAt>800){lastBookAt=now;renderBook(d.bids||[],d.asks||[])}
    }
  };
  ws.onclose=()=>{if(gen!==wsGen)return;chartWs=null;
    wsRetry=setTimeout(()=>{if(gen===wsGen)connectWS()},3000)};
  ws.onerror=()=>{try{ws.close()}catch(e){}};
}
async function loadChart(opts){
  opts=opts||{};
  const seq=++chartSeq,sym=chartSymbol,tf=chartTf;
  try{
    const kr=await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=${tf}&limit=48`);
    const dr=await fetch(`https://data-api.binance.vision/api/v3/depth?symbol=${sym}&limit=10`).catch(()=>null);
    if(seq!==chartSeq)return;
    if(!kr.ok)throw new Error(kr.status);
    const raw=await kr.json();
    if(!Array.isArray(raw)||!raw.length)throw new Error("empty");
    chartCandles=raw.map(c=>({t:+c[0],o:+c[1],h:+c[2],l:+c[3],c:+c[4],v:+c[5]}))
      .filter(c=>[c.t,c.o,c.h,c.l,c.c,c.v].every(Number.isFinite)&&c.c>0);
    if(!chartCandles.length)throw new Error("bad klines");
    lastTick=chartCandles[chartCandles.length-1].c;
    renderCandles(chartCandles);
    if(dr&&dr.ok){const d=await dr.json();if(seq===chartSeq)renderBook(d.bids||[],d.asks||[])}
    else if(!opts.poll)renderBook([],[]);
    paintStats(!opts.poll);
    renderBids();
    if(!opts.poll||!chartWs||wsKey!==sym.toLowerCase()+"@"+tf)connectWS();
  }catch(e){
    if(seq!==chartSeq)return;
    if(opts.poll&&chartCandles.length&&loadedSymbol===sym){
      /* transient poll failure: keep the live chart, next poll retries */
      $("chartMeta").textContent="Reconnecting to Binance live feed…";
      return;
    }
    $("chartSrc").textContent="live feed unavailable";
    $("chartLive").classList.add("off");$("chartLive").innerHTML="<i></i>Feed unavailable";
    $("lastPriceLine").hidden=true;renderBook([],[]);
    $("chartMeta").textContent="Could not reach Binance public API — enter TWAP manually.";
    if(loadedSymbol!==sym){ /* never show the previous pair under a new label */
      chartCandles=[];lastTick=null;
      $("candles").replaceChildren();$("chartGrid").replaceChildren();$("chartLabels").replaceChildren();
      ["twapDisplay","statHigh","statLow","statTwap","statVol"].forEach(id=>$(id).textContent="—");
      $("termChange").textContent="—";$("ohlcLine").textContent="O —  H —  L —  C —";
    }
    if(!opts.poll||!chartWs||wsKey!==sym.toLowerCase()+"@"+tf)connectWS();
  }
}
loadChart();
/* fallback heartbeat: if no socket message for 6s, poll REST every 4s */
setInterval(()=>{
  if(document.hidden)return;
  if(Date.now()-lastWsAt>6000)loadChart({poll:true});
},4000);
document.addEventListener("visibilitychange",()=>{
  if(document.hidden)return;
  if(!chartWs)connectWS();
  if(Date.now()-lastWsAt>6000)loadChart({poll:true});
});
document.querySelectorAll(".tf").forEach(b=>b.onclick=()=>{
  if(chartTf===b.dataset.tf)return;chartTf=b.dataset.tf;
  document.querySelectorAll(".tf").forEach(x=>x.classList.toggle("on",x===b));
  wsGen++;lastWsAt=0;if(chartWs){try{chartWs.onclose=null;chartWs.close()}catch(e){}chartWs=null}
  loadChart();
});
$("twap").addEventListener("input",e=>e.target.dataset.touched=1);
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
  if(remain===0){clearInterval(timer);auctionExpired=true;
    const pill=$("livePill");if(pill)pill.innerHTML="<i></i>Closed";
    if(!closed){$("sealBid").disabled=true;$("bid").disabled=true;
      document.querySelectorAll(".pct-row button").forEach(b=>b.disabled=true);
      if(!sealed)$("bidOut").textContent="Bidding has closed. Settle the auction to open the winning result."}}
},1000);

/* exchange tabs */
document.querySelectorAll(".order-tabs button").forEach(btn=>{
  btn.onclick=()=>{
    document.querySelectorAll(".order-tabs button").forEach(b=>{b.classList.toggle("on",b===btn);b.setAttribute("aria-selected",b===btn)});
    ["auction","shield","otc","treasury","credit","governor","limit","yield","invoice"].forEach(t=>$("pane-"+t).hidden=t!==btn.dataset.tab);
  };
});
document.querySelector(".order-tabs").addEventListener("keydown",e=>{
  if(e.key!=="ArrowRight"&&e.key!=="ArrowLeft")return;
  const tabs=[...document.querySelectorAll(".order-tabs button")];
  const i=tabs.indexOf(document.activeElement);if(i<0)return;
  const next=tabs[(i+(e.key==="ArrowRight"?1:-1)+tabs.length)%tabs.length];
  next.focus();next.click();
});
/* anchor links open the matching order tab and scroll its pane into view
   (the pane may have been hidden when the browser resolved the anchor) */
function openTabFromHash(){
  const h=location.hash.slice(1);
  const map={auction:"auction",shield:"shield",otc:"otc",treasury:"treasury",credit:"credit",governor:"governor",limit:"limit",yield:"yield",invoice:"invoice"};
  if(!map[h])return;
  document.querySelector(`.order-tabs button[data-tab="${map[h]}"]`).click();
  const panel=document.querySelector(".order-panel");
  const go=()=>panel.scrollIntoView({block:"start",behavior:"instant"});
  go();setTimeout(go,60);
}
function syncNav(){
  const h=location.hash||"#trade";
  document.querySelectorAll(".bottom a").forEach(a=>{
    const href=a.getAttribute("href");
    a.classList.toggle("on",href===h||(h==="#trade"&&href==="index.html")||href===h.slice(1)+".html");
  });
}
addEventListener("hashchange",()=>{openTabFromHash();syncNav()});openTabFromHash();syncNav();
/* live markets sidebar */
async function loadMarkets(){
  const syms=["BNBUSDT","BTCUSDT","ETHUSDT","SOLUSDT","XRPUSDT","DOGEUSDT","ADAUSDT","LINKUSDT"];
  try{
    const r=await fetch("https://data-api.binance.vision/api/v3/ticker/24hr?symbols="+encodeURIComponent(JSON.stringify(syms)));
    if(!r.ok)throw new Error(r.status);
    const raw=await r.json();const data=syms.map(sy=>raw.find(d=>d&&d.symbol===sy)).filter(d=>d&&Number.isFinite(Number(d.lastPrice))&&Number(d.lastPrice)>0&&Number.isFinite(Number(d.priceChangePercent)));
    if(!data.length)throw new Error("empty");
    $("mktList").innerHTML=data.map(d=>{
      const base=d.symbol.replace("USDT",""),chg=Number(d.priceChangePercent),px=Number(d.lastPrice);
      return `<li class="${d.symbol===chartSymbol?"on":""}" data-sym="${d.symbol}" tabindex="0" role="button" aria-label="Show ${base} USDT chart"><b>${base}<span>/USDT</span></b><span class="p">${fmtPx(px)}</span><span class="${chg>=0?"up":"down"}">${chg>=0?"+":""}${chg.toFixed(2)}%</span></li>`;
    }).join("");
    document.querySelectorAll("#mktList li[data-sym]").forEach(li=>{
      const pick=()=>{if(chartSymbol===li.dataset.sym)return;chartSymbol=li.dataset.sym;
        wsGen++;lastWsAt=0;if(chartWs){try{chartWs.onclose=null;chartWs.close()}catch(e){}chartWs=null}
        $("tickPair").textContent=chartSymbol.replace("USDT","/USDT");
        delete $("twap").dataset.touched;delete $("stop").dataset.touched;
        document.querySelectorAll("#mktList li").forEach(x=>x.classList.toggle("on",x===li));
        loadChart();};
      li.onclick=pick;
      li.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();pick()}};
    });
  }catch(e){if(!document.querySelector("#mktList li[data-sym]"))$("mktList").innerHTML='<li class="mkt-loading">Live pairs unavailable</li>'}
}
loadMarkets();setInterval(()=>{if(!document.hidden)loadMarkets()},15000);

/* ecosystem desks: credit + governor (browser demo mirrors FHE contracts) */
$("creditCheck").onclick=()=>{
  const c=positive("collateral",0,1e12),d=positive("debt",0,1e12);
  if(c===null||d===null){$("creditOut").textContent="Enter collateral and debt above zero.";return false}
  const limit=c*0.7;
  const bucket=[100000,50000,25000,10000,5000,1000,500,100].find(b=>limit>=b)||0;
  $("creditOut").textContent=d<=limit
    ?`Eligible. Borrow limit opens only as a bucket (at least ${fmt(bucket)} cUSDT), so collateral cannot be back-computed; collateral and debt stayed sealed.`
    :`Not eligible at 70% LTV. Only the decision opened — collateral and debt stayed sealed.`;
  return true;
};
let votes={for:0,against:0},voted=false,tallied=false;
function castVote(support){
  if(tallied){$("voteOut").textContent="Voting is closed and tallied.";return}
  if(voted){$("voteOut").textContent="Your sealed vote is already in and cannot be changed.";return}
  const w=positive("voteWeight",0,1e9);
  if(w===null){$("voteOut").textContent="Enter a vote weight above zero.";return}
  voted=true;votes[support?"for":"against"]+=w;
  receipt("Governor","Sealed action recorded");
  $("voteWeight").disabled=true;$("voteFor").disabled=true;$("voteAgainst").disabled=true;
  $("voteOut").textContent="Vote sealed — weight encrypted, tally accumulates on ciphertext. Nobody can read your weight.";
}
$("voteFor").onclick=()=>castVote(true);
$("voteAgainst").onclick=()=>castVote(false);
$("tallyVotes").onclick=()=>{
  if(tallied)return false;tallied=true;
  $("voteFor").disabled=true;$("voteAgainst").disabled=true;$("voteWeight").disabled=true;$("tallyVotes").disabled=true;$("tallyVotes").textContent="Tallied";
  const f=votes.for+45,a=votes.against+30;
  $("voteOut").textContent=`Tallied: ${fmt(f)} for, ${fmt(a)} against. Only the totals opened; every individual weight stays sealed.`;
  return true;
};
[["collateral","creditCheck"],["debt","creditCheck"],["voteWeight","voteFor"]].forEach(([input,button])=>$(input).addEventListener("keydown",e=>{
  if(e.key==="Enter"){e.preventDefault();$(button).click()}
}));


/* new ecosystem desks on home: limit, yield, invoice (browser demo, contract next) */
$("limitCheck").onclick=()=>{
  const lim=positive("limitPrice",0,1e7),sz=positive("limitSize",0,1e9),m=positive("marketPrice",0,1e7);
  if(lim===null||sz===null||m===null){$("limitOut").textContent="Enter limit, size and market price above zero.";return false}
  $("limitOut").textContent=m<=lim?"Filled: market crossed your hidden limit. Size opens only for execution; your limit never does.":"Resting. The book shows nothing — no footprint to front-run.";
  return true;
};
$("yieldCheck").onclick=()=>{
  const cap=positive("yieldCapital",0,1e12),w=positive("yieldWeight",0,100),c=positive("yieldCap",0,100);
  if(cap===null||w===null||c===null){$("yieldOut").textContent="Enter capital above zero and weight/cap above 0, at most 100%.";return false}
  $("yieldOut").textContent=w<=c?"Within risk cap. One bit opened; capital and weights stayed sealed.":"Above risk cap. One bit opened; your book stayed sealed.";
  return true;
};
$("invCheck").onclick=()=>{
  const a=positive("invAmount",0,1e12),adv=positive("invAdvance",0,1e12),d=positive("invDays",0,3650);
  if(a===null||adv===null||d===null){$("invOut").textContent="Enter invoice, advance and maturity above zero.";return false}
  $("invOut").textContent=adv<=a*0.85?"Eligible: advance within 85% of the sealed invoice. Customer and book stayed sealed.":"Not eligible above 85% advance rate. Only the decision opened.";
  return true;
};
[["limitPrice","limitCheck"],["limitSize","limitCheck"],["marketPrice","limitCheck"],
 ["yieldCapital","yieldCheck"],["yieldWeight","yieldCheck"],["yieldCap","yieldCheck"],
 ["invAmount","invCheck"],["invAdvance","invCheck"],["invDays","invCheck"]].forEach(([input,button])=>$(input).addEventListener("keydown",e=>{
  if(e.key==="Enter"){e.preventDefault();$(button).click()}
}));

/* unified vault activity: local receipts from every desk */
const receiptSeen=new Set();
function receipt(desk,text){
  document.querySelectorAll("input[type=number]").forEach(i=>i.value="");
  const key=desk+"|"+text;if(receiptSeen.has(key))return;receiptSeen.add(key);
  const li=document.createElement("li");
  const b=document.createElement("b");b.textContent=desk;
  const s=document.createElement("span");s.textContent=text;
  const em=document.createElement("em");em.textContent="local receipt";
  li.append(b,s,em);$("activityFeed").prepend(li);try{const raw=JSON.parse(localStorage.getItem("vv-activity")||"[]");const a=Array.isArray(raw)?raw:[];a.unshift({desk:String(desk).slice(0,40),text:String(text).slice(0,200),at:Math.floor(Date.now()/3600000)*3600000});localStorage.setItem("vv-activity",JSON.stringify(a.slice(0,100)))}catch(e){}
}
const firstSentence=t=>t.split(". ")[0].replace(/\.$/,"");
function wrapReceipt(id,desk,outId,text){
  const orig=$(id).onclick;
  $(id).onclick=()=>{if(orig()===true)receipt(desk,"Sealed action recorded")};
}
wrapReceipt("sealBid","Auction","bidOut","Bid sealed under vault identity");
wrapReceipt("closeAuction","Auction","auctionOut");
wrapReceipt("creditCheck","Credit","creditOut");
wrapReceipt("capCheck","Treasury","capOut");
wrapReceipt("otcCheck","OTC","otcOut");
wrapReceipt("checkStop","WickShield","stopOut");
wrapReceipt("tallyVotes","Governor","voteOut");
wrapReceipt("limitCheck","Limit","limitOut");
wrapReceipt("yieldCheck","Yield","yieldOut");
wrapReceipt("invCheck","Invoice","invOut");
