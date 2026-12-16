/* VeilVault assets page: public price + tBNB live, confidential amounts sealed, never invented. */
const $=id=>document.getElementById(id);
const isAddr=a=>typeof a==="string"&&/^0x[0-9a-fA-F]{40}$/.test(a);
const RPC="https://data-seed-prebsc-1-s1.bnbchain.org:8545";
let account=null,sealed=true,bnbUsd=null,tbnbAmount=null;
const short=a=>a.slice(0,6)+"…"+a.slice(-4);
const fmtUsd=v=>"$"+v.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});

function paintValue(){
  if(tbnbAmount===null){$("tbnbValue").textContent="—";return}
  $("tbnbValue").textContent=bnbUsd===null?"Price unavailable":fmtUsd(tbnbAmount*bnbUsd)+" · public only";
  if(!sealed)$("ovTotal").textContent=bnbUsd===null?"Private":fmtUsd(tbnbAmount*bnbUsd)+" public + sealed";
}
async function loadPrice(){
  try{
    const r=await fetch("https://data-api.binance.vision/api/v3/ticker/24hr?symbol=BNBUSDT");
    if(!r.ok)throw new Error("price");
    const j=await r.json();
    bnbUsd=parseFloat(j.lastPrice);
    const ch=parseFloat(j.priceChangePercent);
    if(!Number.isFinite(bnbUsd)||bnbUsd<=0||!Number.isFinite(ch))throw new Error("price");
    $("bnbPrice").textContent=fmtUsd(bnbUsd);
    $("rowBnbPrice").textContent=fmtUsd(bnbUsd);
    const el=$("bnbChange");
    el.textContent=(ch>=0?"+":"")+ch.toFixed(2)+"%";
    el.className=ch>=0?"up":"down";
  }catch(e){
    bnbUsd=null;
    $("bnbPrice").textContent="Unavailable";
    $("rowBnbPrice").textContent="—";
    $("bnbChange").textContent="—";
  }
  paintValue();
}
function setSealed(v){
  sealed=v;
  $("toggleSealed").textContent=v?"Open sealed":"Seal again";
  $("toggleSealed").setAttribute("aria-pressed",String(!v));
  $("cusdtBal").textContent=v?"Sealed":"Sealed · no cUSDT escrow yet";
  $("posBal").textContent=v?"Sealed · 9 desks":"Sealed · demo mirror";
  $("ovTotal").textContent=v?"Private":(tbnbAmount!==null&&bnbUsd!==null?fmtUsd(tbnbAmount*bnbUsd)+" public + sealed":"Private + sealed");
  $("ovSub").textContent=v
    ?"Sealed balances are never totalled in public. Connect to read your public tBNB; confidential amounts stay sealed until you open them."
    :"Opening is owner-only by design. This demo mirror holds no cUSDT escrow yet, so no confidential amount is invented — the sealed state is the honest balance.";
  document.querySelectorAll(".redact").forEach(el=>{el.style.opacity=v?"1":".35"});
}
$("toggleSealed").onclick=()=>setSealed(!sealed);

async function readBalance(addr){
  const r=await fetch(RPC,{method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({jsonrpc:"2.0",id:1,method:"eth_getBalance",params:[addr,"latest"]})});
  if(!r.ok)throw new Error("rpc");
  const j=await r.json();
  if(typeof j.result!=="string"||!/^0x[0-9a-fA-F]+$/.test(j.result))throw new Error("rpc");
  const wei=BigInt(j.result);
  tbnbAmount=Number(wei)/1e18;
  const whole=wei/10n**18n, frac=(wei%10n**18n).toString().padStart(18,"0").slice(0,6).replace(/0+$/,"");
  return whole.toString()+(frac?"."+frac:"");
}
let connecting=false;
async function connect(){
  if(connecting)return;connecting=true;
  const out=$("assetsOut");
  try{await connectInner(out)}finally{connecting=false}
}
async function connectInner(out){
  if(!window.ethereum){out.textContent="No wallet found in this browser. Install a BSC wallet, or explore the desks — the judge demo needs no wallet.";return}
  try{
    const accounts=await window.ethereum.request({method:"eth_requestAccounts"});
    if(!accounts||!isAddr(accounts[0])){out.textContent="Wallet returned no account.";return}
    account=accounts[0];
    let chain=await window.ethereum.request({method:"eth_chainId"});
    if(chain!=="0x61"){
      try{await window.ethereum.request({method:"wallet_switchEthereumChain",params:[{chainId:"0x61"}]});chain=await window.ethereum.request({method:"eth_chainId"})}
      catch(e){
        if(e&&e.code===4902){
          await window.ethereum.request({method:"wallet_addEthereumChain",params:[{chainId:"0x61",chainName:"BNB Smart Chain Testnet",nativeCurrency:{name:"tBNB",symbol:"tBNB",decimals:18},rpcUrls:[RPC],blockExplorerUrls:["https://testnet.bscscan.com"]}]});
          chain=await window.ethereum.request({method:"eth_chainId"});
        }
      }
    }
    $("walletAddr").textContent=short(account);
    $("connect").textContent=short(account);
    if(chain!=="0x61"){out.textContent="Connected, but not on BSC testnet (chain 97). Switch network to read your tBNB balance.";return}
    $("tbnbBal").textContent="Reading…";
    const acct=account,bal=await readBalance(acct);
    if(account!==acct)return; /* account switched mid-read */
    $("tbnbBal").textContent=bal+" tBNB";
    $("rowTbnbAvail").textContent=bal;
    $("rowTbnbTotal").textContent=bal;
    paintValue();
    out.textContent="Connected on BSC testnet. Public tBNB read from chain; confidential assets stay sealed.";
  }catch(e){
    out.textContent=e&&e.code===4001?"Connection rejected in wallet. Nothing was shared.":"Could not read balance right now. Your sealed assets were not touched.";
    if($("tbnbBal").textContent==="Reading…")$("tbnbBal").textContent="—";
  }
}
$("connect").onclick=connect;
if(window.ethereum&&window.ethereum.on){
  window.ethereum.on("accountsChanged",accs=>{
    account=accs&&isAddr(accs[0])?accs[0]:null;
    tbnbAmount=null;
    $("walletAddr").textContent=account?short(account):"Not connected";
    $("connect").textContent=account?short(account):"Connect wallet";
    $("tbnbBal").textContent="—";$("rowTbnbAvail").textContent="—";$("rowTbnbTotal").textContent="—";
    paintValue();
    $("assetsOut").textContent=account?"Account switched in wallet. Connect again to read its balance.":"Wallet disconnected. Sealed assets stay sealed.";
  });
  window.ethereum.on("chainChanged",chain=>{
    $("assetsOut").textContent=chain==="0x61"?"On BSC testnet. Connect to read your balance.":"Not on BSC testnet (chain 97).";
  });
}

/* actions: honest testnet states, no fake transfer */
const ACTIONS={
  deposit:{title:"Deposit tBNB",body:()=>"Deposit is a plain testnet transfer to your own address. Connect first so the address shown is yours, then fund it from the official BNB testnet faucet. Confidential cUSDT deposit opens when escrow lands — it is not faked here."},
  withdraw:{title:"Withdraw",body:()=>"Nothing to withdraw from VeilVault custody: this demo mirror holds no escrow. Auction deposits are uniform 0.001 tBNB on-chain and losing deposits refund at settle; your tBNB never leaves your wallet here."},
  transfer:{title:"Transfer between desks",body:()=>"One vault identity serves all nine desks, so there is no transfer step to fake. Open a desk and your sealed position is already there: Auction, WickShield, OTC, Treasury, Credit, Governor, Limit, Yield, Invoice."}
};
document.querySelectorAll("[data-action]").forEach(btn=>{
  btn.onclick=()=>{
    const a=ACTIONS[btn.dataset.action];
    $("actionPanel").hidden=false;
    $("actionTitle").textContent=a.title;
    $("actionBody").textContent=a.body();
    const isDeposit=btn.dataset.action==="deposit";
    $("faucetLink").hidden=!isDeposit;
    const showAddr=isDeposit&&!!account;
    $("addrBox").hidden=!showAddr;
    $("copyAddr").hidden=!showAddr;
    if(showAddr)$("addrBox").textContent=account;
    if(isDeposit&&!account)$("assetsOut").textContent="Connect your wallet first — depositing to an address that is not yours would lose testnet funds.";
  };
});
$("copyAddr").onclick=async()=>{
  try{await navigator.clipboard.writeText(account);$("assetsOut").textContent="Address copied."}
  catch(e){$("assetsOut").textContent="Copy failed in this browser — select the address and copy it manually."}
};

/* search + filter */
let filter="all";
function applyFilter(){
  const q=$("assetSearch").value.trim().toLowerCase();
  let visible=0;
  document.querySelectorAll("#assetRows tr").forEach(row=>{
    const ok=(filter==="all"||row.dataset.kind===filter)&&(!q||row.dataset.name.includes(q));
    row.hidden=!ok; if(ok)visible++;
  });
  $("assetEmpty").hidden=visible>0;
}
$("assetSearch").addEventListener("input",applyFilter);
document.querySelectorAll(".chip").forEach(chip=>{
  chip.onclick=()=>{
    filter=chip.dataset.filter;
    document.querySelectorAll(".chip").forEach(c=>{c.classList.toggle("on",c===chip);c.setAttribute("aria-pressed",String(c===chip))});
    applyFilter();
  };
});

setSealed(true);
loadPrice();
setInterval(loadPrice,15000);
