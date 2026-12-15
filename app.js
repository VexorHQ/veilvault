const $=id=>document.getElementById(id);
const bids=[{who:"Bidder A",amt:3900},{who:"Bidder B",amt:4650},{who:"Bidder C",amt:4100}];
let sealed=false,closed=false;
function renderBids(){$("bidList").innerHTML=bids.map(b=>`<li><span>${b.who}</span><span>${closed&&b.winner?b.amt.toLocaleString()+" cUSDT — winner":"sealed · euint64"}</span></li>`).join("")}
renderBids();
$("sealBid").onclick=()=>{const v=+$("bid").value;if(!(v>0)){$("bidOut").textContent="Enter a bid above zero.";return}
 if(!sealed){bids.push({who:"You",amt:v});sealed=true}
 $("bidOut").textContent="Bid sealed — nobody can read it, including us. Deposit cap 5,000 cUSDT is uniform and does not reveal your bid.";
 renderBids()};
$("closeAuction").onclick=()=>{if(closed)return;closed=true;
 const w=bids.reduce((a,b)=>b.amt>a.amt?b:a);w.winner=true;renderBids();
 $("auctionOut").textContent=`Settled: ${w.who} wins at ${w.amt.toLocaleString()} cUSDT. Every losing bid stays sealed forever; refunds are automatic.`};
$("checkStop").onclick=()=>{const s=+$("stop").value,t=+$("twap").value;
 $("stopOut").textContent=t<=s?"Triggered: TWAP crossed your confidential stop. Execution amount opens, the exact threshold never does."
 :"Armed. TWAP is above your confidential stop — hunters see the TWAP, never your level."};
$("otcCheck").onclick=()=>{$("otcOut").textContent=+$("otcSize").value===+$("otcQuote").value
 ?"Match found on ciphertext. Neither order was shown to the market; escrow settles both sides."
 :"No match. Neither size was revealed to the other side."};
$("capCheck").onclick=()=>{$("capOut").textContent=+$("prop").value<=20000
 ?"Within cap. The contract published one bit; budget and amount stayed encrypted."
 :"Above cap. One bit published; neither number was revealed."};
const steps=["Send encrypted bids — amounts never leave ciphertext","Contract evaluates bids with Zama FHE on BSC testnet","Auction closes at the fixed deadline","Only the winning result is opened","Settlement pays the seller, refunds losers automatically","Losing bids remain sealed forever — this is the proof"];
let step=0;function renderSteps(){$("steps").innerHTML=steps.map((s,i)=>`<li class="${i<step?"done":""}">${s}</li>`).join("")}
renderSteps();
$("nextStep").onclick=()=>{if(step<steps.length){step++;renderSteps();
 $("demoOut").textContent=step===steps.length?"Demo complete: winner settled, losing bids still unknown.":"Step "+step+" of 6 done. Public so far: wallets, timing, deposit cap."}};
$("resetDemo").onclick=()=>{step=0;renderSteps();$("demoOut").textContent=""};
$("connect").onclick=async()=>{if(!window.ethereum){$("netnote").textContent="No wallet found. The judge demo above needs no wallet.";return}
 try{const a=await window.ethereum.request({method:"eth_requestAccounts"});
 $("connect").textContent=a[0].slice(0,6)+"…"+a[0].slice(-4)}catch(e){$("netnote").textContent="Signature rejected — nothing was sent, your inputs are kept."}};
