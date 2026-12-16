// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint64, euint8, ebool, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title VeilVault sealed-bid auction (flagship module)
/// @notice Bids are encrypted end-to-end with Zama FHE on BNB Smart Chain.
///         The contract tracks the highest bid and the winner index entirely
///         on ciphertext (FHE.gt + FHE.select). After the deadline only the
///         winning amount and winner index are made publicly decryptable;
///         losing bids are never opened. Settlement verifies the KMS
///         decryption proof on-chain via FHE.checkSignatures, then refunds
///         every losing bidder their uniform deposit.
/// @dev Uniform deposit: every bidder escrows exactly `depositCap`, so the
///      public deposit never reveals the bid amount. Bid amounts are
///      abstract units (e.g. cUSDT minor units); the deposit is tBNB escrow
///      that guarantees the winner cannot walk away and losers are refunded.
contract VeilVaultAuction is ZamaBscConfig {
    uint8 public constant MAX_BIDDERS = 16;

    address public immutable seller;
    uint256 public immutable deadline;
    uint256 public immutable depositCap;
    uint64 public immutable maxBid;

    address[] public bidders;
    mapping(address => bool) public hasBid;
    mapping(address => uint256) public claimable;
    bool private _claimLock;

    euint64 private _highestBid;
    euint8 private _winnerIndex;
    bool private _hasHighest;

    bool public closed;
    bool public settled;
    address public winner;
    uint64 public winningBid;

    event BidSealed(address indexed bidder, uint8 index);
    event Closed(uint8 bidderCount);
    event Settled(address indexed winner, uint64 winningBid);
    event Refunded(address indexed bidder, uint256 amount);
    event ClaimCredited(address indexed account, uint256 amount);

    constructor(uint256 _deadline, uint256 _depositCap, uint64 _maxBid) {
        require(_deadline > block.timestamp, "deadline in past");
        require(_deadline <= block.timestamp + 365 days, "deadline too far");
        require(_depositCap > 0, "deposit required");
        require(_maxBid > 0, "max bid required");
        seller = msg.sender;
        deadline = _deadline;
        depositCap = _depositCap;
        maxBid = _maxBid;
    }

    /// @notice Submit a sealed bid. `encryptedBid` is an external euint64
    ///         produced by the Zama SDK bound to this contract and sender.
    function sealBid(externalEuint64 encryptedBid, bytes calldata inputProof) external payable {
        require(block.timestamp < deadline, "bidding closed");
        require(msg.value == depositCap, "uniform deposit only");
        require(msg.sender != seller, "seller cannot bid");
        require(!hasBid[msg.sender], "one bid per bidder");
        require(bidders.length < MAX_BIDDERS, "auction full");

        euint64 bid = FHE.min(FHE.fromExternal(encryptedBid, inputProof), FHE.asEuint64(maxBid));
        FHE.allowThis(bid);
        FHE.allow(bid, msg.sender);

        uint8 index = uint8(bidders.length);
        if (!_hasHighest) {
            _highestBid = bid;
            _winnerIndex = FHE.asEuint8(index);
            _hasHighest = true;
        } else {
            ebool isHigher = FHE.gt(bid, _highestBid);
            _highestBid = FHE.select(isHigher, bid, _highestBid);
            _winnerIndex = FHE.select(isHigher, FHE.asEuint8(index), _winnerIndex);
        }
        FHE.allowThis(_highestBid);
        FHE.allowThis(_winnerIndex);

        hasBid[msg.sender] = true;
        bidders.push(msg.sender);
        emit BidSealed(msg.sender, index);
    }

    /// @notice After the deadline, mark only the result (winning amount +
    ///         winner index) publicly decryptable. Losing bids stay sealed.
    function close() external {
        require(block.timestamp >= deadline, "too early");
        require(!closed, "already closed");
        require(bidders.length >= 2, "need at least 2 bidders");
        closed = true;
        FHE.makePubliclyDecryptable(_highestBid);
        FHE.makePubliclyDecryptable(_winnerIndex);
        emit Closed(uint8(bidders.length));
    }

    /// @notice Settle with the KMS-proven public decryption of
    ///         (winnerIndex, winningBid) in that handle order.
    ///         Refunds every losing bidder; the winner's deposit goes to
    ///         the seller as the settlement escrow release.
    function settle(bytes calldata abiEncodedCleartexts, bytes calldata decryptionProof) external {
        require(closed, "not closed");
        require(!settled, "already settled");

        bytes32[] memory handles = new bytes32[](2);
        handles[0] = FHE.toBytes32(_winnerIndex);
        handles[1] = FHE.toBytes32(_highestBid);
        FHE.checkSignatures(handles, abiEncodedCleartexts, decryptionProof);

        (uint8 winnerIdx, uint64 amount) = abi.decode(abiEncodedCleartexts, (uint8, uint64));
        require(winnerIdx < bidders.length, "bad winner index");

        settled = true;
        winner = bidders[winnerIdx];
        winningBid = amount;
        emit Settled(winner, amount);

        // Pull payments: a recipient that rejects ETH can never lock
        // settlement or anyone else's refund (push-payment DoS).
        for (uint256 i = 0; i < bidders.length; i++) {
            address bidder = bidders[i];
            if (bidder == winner) continue;
            claimable[bidder] += depositCap;
            emit ClaimCredited(bidder, depositCap);
        }
        claimable[seller] += depositCap;
        emit ClaimCredited(seller, depositCap);
    }

    /// @notice Withdraw credited refund / seller escrow. CEI + lock.
    function claim() external {
        require(!_claimLock, "reentrant");
        uint256 amount = claimable[msg.sender];
        require(amount > 0, "nothing to claim");
        claimable[msg.sender] = 0;
        _claimLock = true;
        (bool ok,) = msg.sender.call{value: amount}("");
        _claimLock = false;
        require(ok, "claim failed");
        emit Refunded(msg.sender, amount);
    }

    function bidderCount() external view returns (uint256) {
        return bidders.length;
    }

    /// @notice Encrypted result handles, for SDK public decryption after close.
    function resultHandles() external view returns (bytes32 winnerIndexHandle, bytes32 highestBidHandle) {
        return (FHE.toBytes32(_winnerIndex), FHE.toBytes32(_highestBid));
    }
}
