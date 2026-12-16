/* VeilVault wallet page: public tBNB read live, confidential balances sealed. */
const $=id=>document.getElementById(id);
const isAddr=a=>typeof a==="string"&&/^0x[0-9a-fA-F]{40}$/.test(a);
const RPC="https://data-seed-prebsc-1-s1.bnbchain.org:8545";
let account=null,sealed=true;
const short=a=>a.slice(0,6)+"…"+a.slice(-4);
function setSealed(v){
  sealed=v;
  $("cusdtBal").textContent=v?"Sealed":"Sealed · no cUSDT escrow yet";
  $("posBal").textContent=v?"Sealed":"Sealed · demo mirror";
  $("toggleSealed").textContent=v?"Open sealed balances":"Seal balances again";
  $("toggleSealed").setAttribute("aria-pressed",String(!v));
  document.querySelectorAll(".redact").forEach(el=>{el.style.opacity=v?"1":".35"});
}
$("toggleSealed").onclick=()=>{
  setSealed(!sealed);
  $("walletPageOut").textContent=sealed
    ?"Balances sealed again. Nothing confidential is shown."
    :"Opening is owner-only by design. This demo mirror holds no cUSDT escrow yet, so no amount is invented — the sealed state is the honest balance.";
};
async function readBalance(addr){
  const r=await fetch(RPC,{method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({jsonrpc:"2.0",id:1,method:"eth_getBalance",params:[addr,"latest"]})});
  if(!r.ok)throw new Error("rpc");
  const j=await r.json();
  if(typeof j.result!=="string"||!/^0x[0-9a-fA-F]+$/.test(j.result))throw new Error("rpc");
  const wei=BigInt(j.result);
  const whole=wei/10n**18n, frac=(wei%10n**18n).toString().padStart(18,"0").slice(0,6).replace(/0+$/,"");
  return whole.toString()+(frac?"."+frac:"")+" tBNB";
}
let connecting=false;
async function connect(){
  if(connecting)return;connecting=true;
  const out=$("walletPageOut");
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
    $("walletConnect").textContent="Refresh balance";
    if(chain!=="0x61"){out.textContent="Connected, but not on BSC testnet (chain 97). Switch network to read your tBNB balance.";return}
    $("tbnbBal").textContent="Reading…";
    const acct=account,bal=await readBalance(acct);
    if(account!==acct)return; /* account switched mid-read: never show stale balance */
    $("tbnbBal").textContent=bal;
    out.textContent="Connected on BSC testnet. Public tBNB read from chain; confidential balances stay sealed until you open them.";
  }catch(e){
    out.textContent=e&&e.code===4001?"Connection rejected in wallet. Nothing was shared.":"Could not read balance right now. Your sealed balances were not touched.";
    if($("tbnbBal").textContent==="Reading…")$("tbnbBal").textContent="—";
  }
}
$("walletConnect").onclick=connect;
$("connect").onclick=connect;
if(window.ethereum&&window.ethereum.on){
  window.ethereum.on("accountsChanged",accs=>{
    account=accs&&isAddr(accs[0])?accs[0]:null;
    $("walletAddr").textContent=account?short(account):"Not connected";
    $("connect").textContent=account?short(account):"Connect wallet";
    $("tbnbBal").textContent="—"; /* never show previous account balance */
    $("walletPageOut").textContent=account?"Account switched in wallet. Refresh to read its balance.":"Wallet disconnected. Sealed balances stay sealed.";
  });
  window.ethereum.on("chainChanged",chain=>{
    $("walletPageOut").textContent=chain==="0x61"?"On BSC testnet. Refresh to read your balance.":"Not on BSC testnet (chain 97).";
  });
}
setSealed(true);
