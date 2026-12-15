const $=id=>document.getElementById(id);
const bids=[{who:"Bidder A",amt:3900,w:104},{who:"Bidder B",amt:4650,w:76},{who:"Bidder C",amt:4100,w:128}];
let sealed=false,closed=false;
function positive(id){
  const el=$(id),v=Number(el.value);
  const ok=el.value.trim()!==""&&Number.isFinite(v)&&v>0;
  el.setAttribute("aria-invalid",ok?"false":"true");
  return ok?v:null;
}
function renderBids(){
  $("bidList").innerHTML=bids.map(b=>closed&&b.winner
    ?`<li><span class="who">${b.who}</span><span class="win">${b.amt.toLocaleString()} cUSDT — winner, opened</span></li>`
    :`<li><span class="who">${b.who}</span><span class="redact" style="--w:${b.w}px"></span><span class="sealed-tag">${closed?"sealed forever":"sealed · euint64"}</span></li>`).join("");
  $("bidderCount").textContent=bids.length+" sealed";
}
renderBids();
$("sealBid").onclick=()=>{
  if(closed){$("bidOut").textContent="This auction is settled. Reload the page to run it again.";return}
  if(sealed){$("bidOut").textContent="Your bid is already sealed and cannot be edited — that is the point of sealing it.";return}
  const v=positive("bid");
  if(v===null){$("bidOut").textContent="Enter a bid above zero.";return}
  if(v>5000){$("bid").setAttribute("aria-invalid","true");
    $("bidOut").textContent="Bid exceeds the 5,000 cUSDT uniform deposit cap. Lower it to 5,000 or less so the deposit cannot leak your bid.";return}
  bids.push({who:"You",amt:v,w:92});sealed=true;
  $("bid").disabled=true;$("sealBid").disabled=true;$("sealBid").textContent="Bid sealed";
  $("bidOut").textContent="Bid sealed — nobody can read it, including us. The 5,000 cUSDT deposit cap is uniform and does not reveal your bid.";
  renderBids();
};
$("closeAuction").onclick=()=>{
  if(closed)return;closed=true;
  const w=bids.reduce((a,b)=>b.amt>a.amt?b:a);w.winner=true;renderBids();
  $("sealBid").disabled=true;$("bid").disabled=true;
  $("closeAuction").disabled=true;$("closeAuction").textContent="Auction settled";
  $("auctionOut").textContent=`Settled: ${w.who} ${w.who==="You"?"win":"wins"} at ${w.amt.toLocaleString()} cUSDT. Every losing bid stays sealed forever; refunds are automatic.`;
};
$("checkStop").onclick=()=>{
  const s=positive("stop"),t=positive("twap");
  if(s===null||t===null){$("stopOut").textContent="Enter a trigger price and a current TWAP, both above zero.";return}
  $("stopOut").textContent=t<=s
    ?"Triggered: TWAP crossed your confidential stop. The execution amount opens, the exact threshold never does."
    :"Armed. TWAP is above your confidential stop — hunters see the TWAP, never your level.";
};
$("otcCheck").onclick=()=>{
  const a=positive("otcSize"),b=positive("otcQuote");
  if(a===null||b===null){$("otcOut").textContent="Enter both sizes above zero — empty orders cannot match.";return}
  $("otcOut").textContent=a===b
    ?"Match found on ciphertext. Neither order was shown to the market; escrow settles both sides."
    :"No match. Neither size was revealed to the other side.";
};
$("capCheck").onclick=()=>{
  const v=positive("prop");
  if(v===null){$("capOut").textContent="Enter a proposal amount above zero.";return}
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
$("connect").onclick=async()=>{
  const btn=$("connect"),out=$("walletOut");
  if(!window.ethereum){out.textContent="No wallet found in this browser. The judge demo needs no wallet.";return}
  btn.disabled=true;const label=btn.textContent;btn.textContent="Connecting…";
  try{
    const accounts=await window.ethereum.request({method:"eth_requestAccounts"});
    if(!accounts||!accounts[0])throw new Error("no account");
    const chain=await window.ethereum.request({method:"eth_chainId"});
    if(chain!=="0x61"){
      try{await window.ethereum.request({method:"wallet_switchEthereumChain",params:[{chainId:"0x61"}]})}
      catch(e){out.textContent="Wallet connected, but not on BSC testnet (chain 97). Switch network in your wallet to use the testnet contract."}
    }
    btn.textContent=accounts[0].slice(0,6)+"…"+accounts[0].slice(-4);
    if(chain==="0x61")out.textContent="Connected on BSC testnet.";
  }catch(e){
    btn.textContent=label;
    out.textContent="Connection rejected — nothing was sent, your inputs are kept.";
  }finally{btn.disabled=false}
};
/* Enter in a field runs that module's action */
[["bid","sealBid"],["stop","checkStop"],["twap","checkStop"],["otcSize","otcCheck"],["otcQuote","otcCheck"],["prop","capCheck"]]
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
