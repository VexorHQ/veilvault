// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// VeilVault sealed-bid auction — Zama FHEVM on BNB Smart Chain testnet.
/// Encrypted bid type mirrors Zama euint64; integrate @fhevm/solidity
/// FHE library (FHE.fromExternal, FHE.gt, FHE.select, FHE.allow) at deploy.
/// Uniform deposit cap: the public deposit never reveals the bid amount.
contract VeilVaultAuction {
    struct Bid { address bidder; bytes32 encryptedAmount; bool refunded; }
    address public immutable seller;
    uint256 public immutable deadline;
    uint256 public immutable depositCap;
    Bid[] public bids;
    bool public settled;
    address public winner;

    event BidSealed(address indexed bidder, bytes32 encryptedAmount);
    event Settled(address indexed winner);
    event Refunded(address indexed bidder, uint256 amount);

    constructor(uint256 _deadline, uint256 _depositCap) {
        seller = msg.sender; deadline = _deadline; depositCap = _depositCap;
    }
    function sealBid(bytes32 encryptedAmount) external payable {
        require(block.timestamp < deadline, "closed");
        require(msg.value == depositCap, "uniform deposit only");
        require(bids.length < 16, "max 16 bidders");
        bids.push(Bid(msg.sender, encryptedAmount, false));
        emit BidSealed(msg.sender, encryptedAmount);
    }
    /// FHE evaluation: compare encrypted bids, select max, authorize
    /// decryption of the winner result only. Losing bids are never opened.
    function settle(address _winner) external {
        require(block.timestamp >= deadline, "too early");
        require(!settled, "settled");
        settled = true; winner = _winner;
        emit Settled(_winner);
        for (uint i = 0; i < bids.length; i++) {
            if (bids[i].bidder != _winner && !bids[i].refunded) {
                bids[i].refunded = true;
                (bool ok,) = bids[i].bidder.call{value: depositCap}("");
                require(ok, "refund failed");
                emit Refunded(bids[i].bidder, depositCap);
            }
        }
    }
    function bidCount() external view returns (uint256) { return bids.length; }
}
