/* VeilVault desk pages: same demo logic as the exchange home, guarded per page. */
const $=id=>document.getElementById(id);
const isAddr=a=>typeof a==="string"&&/^0x[0-9a-fA-F]{40}$/.test(a);
const fmt=v=>v.toLocaleString("en-US",{maximumFractionDigits:6});
function positive(id,min=0,max=Infinity){
  const el=$(id);if(!el)return null;
  const v=Number(el.value);
  const ok=el.value.trim()!==""&&Number.isFinite(v)&&v>min&&v<=max;
  el.setAttribute("aria-invalid",ok?"false":"true");
  return ok?v:null;
}
function on(id,fn){const e=$(id);if(e)e.onclick=fn}
function receipt(desk,text){try{const raw=JSON.parse(localStorage.getItem("vv-activity")||"[]");
 const a=Array.isArray(raw)?raw:[];a.unshift({desk:String(desk).slice(0,40),text:String(text).slice(0,200),at:Math.floor(Date.now()/3600000)*3600000});
 localStorage.setItem("vv-activity",JSON.stringify(a.slice(0,100)))}catch(e){}}
function enter(input,button){const e=$(input);if(e)e.addEventListener("keydown",ev=>{
  if(ev.key==="Enter"){ev.preventDefault();const b=$(button);if(b)b.click()}})}

/* connect wallet (same behaviour as home) */
let connectedAccount=null;
on("connect",async()=>{
  const btn=$("connect"),out=$("walletOut");
  if(connectedAccount){out.textContent="Connected: "+connectedAccount.slice(0,6)+"…"+connectedAccount.slice(-4)+" on BSC testnet. Disconnect in your wallet to switch accounts.";return}
  if(!window.ethereum){out.textContent="No wallet found in this browser. The desk demo needs no wallet.";return}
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
});

/* auction */
if($("sealBid")){
  const bids=[{who:"Bidder A",amt:3900},{who:"Bidder B",amt:4650},{who:"Bidder C",amt:4100}];
  const RESERVE=3500;let sealed=false,closed=false;
  const render=()=>{
    $("bidList").innerHTML=bids.map(b=>closed&&b.winner
      ?`<li><span class="who">${b.who}</span><span class="win">${fmt(b.amt)} cUSDT — winner, opened</span></li>`
      :`<li><span class="who">${b.who}</span><span class="redact"></span><span class="sealed-tag">${closed?"Sealed forever":"Sealed"}</span></li>`).join("");
  };
  render();
  on("sealBid",()=>{
    if(closed){$("bidOut").textContent="This auction is settled. Reload the page to run it again.";return}
    if(sealed){$("bidOut").textContent="Your bid is already sealed and cannot be edited — that is the point of sealing it.";return}
    const v=positive("bid",0,5000);
    if(v===null){$("bidOut").textContent=Number($("bid").value)>5000?"Bid exceeds the 5,000 cUSDT uniform deposit cap. Lower it to 5,000 or less so the deposit cannot leak your bid.":"Enter a bid above zero, up to the 5,000 cUSDT cap.";return}
    bids.push({who:"You",amt:v});sealed=true;
    $("bid").disabled=true;$("sealBid").disabled=true;$("sealBid").textContent="Bid sealed";
    document.querySelectorAll(".pct-row button").forEach(b=>b.disabled=true);
    receipt("Auction","Bid sealed under vault identity");
    $("bidOut").textContent="Bid sealed — nobody can read it, including us. The 5,000 cUSDT deposit cap is uniform and does not reveal your bid.";
    render();
  });
  document.querySelectorAll(".pct-row button").forEach(b=>b.onclick=()=>{
    if(sealed||closed)return;
    $("bid").value=String(5000*Number(b.dataset.pct)/100);
    $("bid").setAttribute("aria-invalid","false");$("bid").focus();
  });
  on("closeAuction",()=>{
    if(closed)return;closed=true;
    const w=bids.reduce((a,b)=>b.amt>a.amt?b:a);
    const tie=bids.filter(b=>b.amt===w.amt).length>1;
    $("sealBid").disabled=true;$("bid").disabled=true;
    document.querySelectorAll(".pct-row button").forEach(b=>b.disabled=true);
    $("closeAuction").disabled=true;$("closeAuction").textContent="Auction settled";
    if(w.amt<RESERVE){render();
      $("auctionOut").textContent="No sale: the highest bid stayed below the hidden reserve. Every bid remains sealed and all deposits refund automatically.";
      return}
    w.winner=true;render();receipt("Auction","Auction settled, winner opened, losers sealed");
    $("auctionOut").textContent=`Settled: ${w.who} ${w.who==="You"?"win":"wins"} at ${fmt(w.amt)} cUSDT${tie?" (tie broken by earliest sealed bid)":""}. Reserve check passed on ciphertext. Every losing bid stays sealed forever; refunds are automatic.`;
  });
  enter("bid","sealBid");
}

/* wickshield: live BNB price prefill from Binance public API */
if($("checkStop")){
  fetch("https://data-api.binance.vision/api/v3/ticker/price?symbol=BNBUSDT")
    .then(r=>r.ok?r.json():null).then(d=>{
      if(!d)return;const px=Number(d.price);if(!Number.isFinite(px)||px<=0)return;
      if(!$("twap").dataset.touched)$("twap").value=px.toFixed(2);
      if(!$("stop").dataset.touched)$("stop").value=(px*0.95).toFixed(2);
    }).catch(()=>{/* manual entry still works */});
  ["twap","stop"].forEach(id=>$(id).addEventListener("input",e=>e.target.dataset.touched=1));
  on("checkStop",()=>{
    const s=positive("stop",0,1e7),t=positive("twap",0,1e7),sz=positive("stopSize",0,1e9);
    if(s===null||t===null||sz===null){$("stopOut").textContent="Enter a trigger price, a current TWAP and a sell amount — all above zero, within sane bounds.";return}
    receipt("WickShield",t<=s?"Confidential stop triggered, size opened":"Confidential stop armed");
    $("stopOut").textContent=t<=s
      ?`Triggered: TWAP crossed your confidential stop. Your sealed sell amount (${fmt(sz)} BNB) opens for execution; the exact threshold never does.`
      :"Armed. TWAP is above your confidential stop — hunters see the TWAP, never your level or size.";
  });
  enter("stop","checkStop");enter("twap","checkStop");enter("stopSize","checkStop");
}

/* otc */
on("otcCheck",()=>{
  const a=positive("otcSize",0,1e12),b=positive("otcQuote",0,1e12),
        lim=positive("otcLimit",0,1e7),pr=positive("otcPrice",0,1e7);
  if(a===null||b===null||lim===null||pr===null){$("otcOut").textContent="Enter both sizes and both prices above zero — empty orders cannot match.";return}
  receipt("OTC",(a===b&&pr<=lim)?"Block matched on ciphertext":"No match, nothing revealed");
  $("otcOut").textContent=(a===b&&pr<=lim)
    ?"Match found on ciphertext: sizes equal and the counterparty price is within your hidden limit. Neither order was shown to the market; escrow settles both sides."
    :"No match. Neither size nor price was revealed to the other side.";
});
enter("otcSize","otcCheck");enter("otcQuote","otcCheck");enter("otcLimit","otcCheck");enter("otcPrice","otcCheck");

/* treasury */
on("capCheck",()=>{
  const v=positive("prop",0,1e12);
  if(v===null){$("capOut").textContent="Enter a proposal amount above zero, within sane bounds.";return}
  receipt("Treasury",v<=20000?"Proposal within cap — one bit":"Proposal above cap — one bit");
  $("capOut").textContent=v<=20000
    ?"Within cap. The contract published one bit; budget and amount stayed encrypted."
    :"Above cap. One bit published; neither number was revealed.";
});
enter("prop","capCheck");

/* credit */
on("creditCheck",()=>{
  const c=positive("collateral",0,1e12),d=positive("debt",0,1e12);
  if(c===null||d===null){$("creditOut").textContent="Enter collateral and debt above zero.";return}
  const limit=c*0.7;
  receipt("Credit",d<=limit?"Eligible, borrow limit opened":"Not eligible, decision only opened");
  $("creditOut").textContent=d<=limit
    ?`Eligible. Borrow limit ${fmt(limit)} cUSDT opened; your collateral and debt stayed sealed.`
    :"Not eligible at 70% LTV. Only the decision opened — collateral and debt stayed sealed.";
});
enter("collateral","creditCheck");enter("debt","creditCheck");enter("voteWeight","voteFor");

/* governor */
if($("voteFor")){
  let votes={for:0,against:0},voted=false,tallied=false;
  const cast=support=>{
    if(tallied){$("voteOut").textContent="Voting is closed and tallied.";return}
    if(voted){$("voteOut").textContent="Your sealed vote is already in and cannot be changed.";return}
    const w=positive("voteWeight",0,1e9);
    if(w===null){$("voteOut").textContent="Enter a vote weight above zero.";return}
    voted=true;votes[support?"for":"against"]+=w;receipt("Governor","Sealed vote cast under vault identity");
    $("voteWeight").disabled=true;$("voteFor").disabled=true;$("voteAgainst").disabled=true;
    $("voteOut").textContent="Vote sealed — weight encrypted, tally accumulates on ciphertext. Nobody can read your weight.";
  };
  on("voteFor",()=>cast(true));
  on("voteAgainst",()=>cast(false));
  on("tallyVotes",()=>{
    if(tallied)return;tallied=true;
    $("voteFor").disabled=true;$("voteAgainst").disabled=true;$("voteWeight").disabled=true;
    $("tallyVotes").disabled=true;$("tallyVotes").textContent="Tallied";
    receipt("Governor","Sealed votes tallied, totals opened");
    $("voteOut").textContent=`Tallied: ${fmt(votes.for+45)} for, ${fmt(votes.against+30)} against. Only the totals opened; every individual weight stays sealed.`;
  });
}

if(window.ethereum&&window.ethereum.on){
  window.ethereum.on("accountsChanged",accs=>{
    connectedAccount=accs&&isAddr(accs[0])?accs[0]:null;
    const b=$("connect");if(b)b.textContent=connectedAccount?connectedAccount.slice(0,6)+"…"+connectedAccount.slice(-4):"Connect wallet";
    const o=$("walletOut");if(o)o.textContent=connectedAccount?"Account switched in wallet.":"Wallet disconnected.";
  });
  window.ethereum.on("chainChanged",chain=>{
    const o=$("walletOut");if(o&&connectedAccount)o.textContent=chain==="0x61"?"Connected on BSC testnet."
      :"Network changed away from BSC testnet (chain 97).";
  });
}

/* new ecosystem desks: limit, yield, invoice (browser demo, contract next) */
on("limitCheck",()=>{
  const lim=positive("limitPrice",0,1e7),sz=positive("limitSize",0,1e9),m=positive("marketPrice",0,1e7);
  if(lim===null||sz===null||m===null){$("limitOut").textContent="Enter limit, size and market price above zero.";return}
  receipt("Limit",m<=lim?"Sealed limit filled, size opened":"Sealed limit resting, nothing revealed");
  $("limitOut").textContent=m<=lim?`Filled: market crossed your hidden limit. Size ${fmt(sz)} BNB opens for execution; your limit never does.`:"Resting. The book shows nothing — no footprint to front-run.";
});
enter("limitPrice","limitCheck");enter("limitSize","limitCheck");enter("marketPrice","limitCheck");
on("yieldCheck",()=>{
  const cap=positive("yieldCapital",0,1e12),w=positive("yieldWeight",0,100),c=positive("yieldCap",0,100);
  if(cap===null||w===null||c===null){$("yieldOut").textContent="Enter capital above zero and weight/cap above 0, at most 100%.";return}
  receipt("Yield",w<=c?"Allocation within risk cap — one bit":"Allocation above risk cap — one bit");
  $("yieldOut").textContent=w<=c?"Within risk cap. One bit opened; capital and weights stayed sealed.":"Above risk cap. One bit opened; your book stayed sealed.";
});
enter("yieldCapital","yieldCheck");enter("yieldWeight","yieldCheck");enter("yieldCap","yieldCheck");
on("invCheck",()=>{
  const a=positive("invAmount",0,1e12),adv=positive("invAdvance",0,1e12),d=positive("invDays",0,3650);
  if(a===null||adv===null||d===null){$("invOut").textContent="Enter invoice, advance and maturity above zero.";return}
  const ok=adv<=a*0.85;
  receipt("Invoice",ok?"Advance eligible, amount sealed":"Advance not eligible, decision only");
  $("invOut").textContent=ok?`Eligible: advance ${fmt(adv)} cUSDT within 85% of the sealed invoice. Customer and book stayed sealed.`:"Not eligible above 85% advance rate. Only the decision opened.";
});
enter("invAmount","invCheck");enter("invAdvance","invCheck");enter("invDays","invCheck");
