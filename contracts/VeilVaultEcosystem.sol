// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, euint64, ebool, externalEbool, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title VeilVault ecosystem — interconnected confidential finance desks
/// @notice One vault identity, many desks. Every desk computes on Zama FHE
///         ciphertext (euint64) on BNB Smart Chain and opens only its
///         result, with the KMS decryption proof verified on-chain via
///         FHE.checkSignatures. Inputs that must stay secret forever
///         (losing bids, stop thresholds, vote weights, collateral) are
///         never made decryptable.

/// @notice Shared vault identity + desk registry + public audit log.
///         The log records desk, actor and outcome hash only — never amounts.
contract VeilVaultCore {
    address public immutable owner;
    string public vaultName;
    mapping(bytes32 => address) public desks;
    bytes32[] public deskIds;
    uint256 public auditCount;

    event DeskRegistered(bytes32 indexed deskId, address desk);
    event Audit(bytes32 indexed deskId, address indexed actor, bytes32 outcomeHash, uint256 at);

    constructor(string memory _vaultName) {
        owner = msg.sender;
        vaultName = _vaultName;
    }

    function registerDesk(bytes32 deskId, address desk) external {
        require(msg.sender == owner, "owner only");
        require(desk != address(0), "zero desk");
        require(deskId != bytes32(0), "zero desk id");
        require(desks[deskId] == address(0), "desk already registered");
        deskIds.push(deskId);
        desks[deskId] = desk;
        emit DeskRegistered(deskId, desk);
    }

    function logAudit(bytes32 deskId, bytes32 outcomeHash) external {
        require(desks[deskId] == msg.sender, "registered desk only");
        auditCount++;
        emit Audit(deskId, msg.sender, outcomeHash, block.timestamp);
    }

    function deskCount() external view returns (uint256) {
        return deskIds.length;
    }
}

interface IVeilCore {
    function logAudit(bytes32 deskId, bytes32 outcomeHash) external;
}

abstract contract VeilDesk {
    IVeilCore public immutable core;
    bytes32 public immutable deskId;

    constructor(address _core, bytes32 _deskId) {
        require(_core != address(0), "zero core");
        core = IVeilCore(_core);
        deskId = _deskId;
    }

    function _audit(bytes32 outcomeHash) internal {
        // Audit logging must never block settlement.
        try core.logAudit(deskId, outcomeHash) {} catch {}
    }
}

/// @notice WickShield: stop-loss whose trigger + size are encrypted.
///         A keeper supplies the public TWAP; the contract compares it to
///         the sealed trigger on ciphertext. Only (triggered, size) open —
///         the threshold itself is never decryptable, so it cannot be hunted.
contract WickShield is ZamaBscConfig, VeilDesk {
    address public immutable owner;
    address public immutable keeper;
    euint64 private _trigger;
    euint64 private _size;
    ebool private _triggered;
    euint64 private _openSize;
    bool public armed;
    bool public checked;
    bool public executed;
    bool public wasTriggered;
    uint64 public executedSize;

    event Armed(address indexed owner);
    event Checked(uint64 publicTwap);
    event Executed(bool triggered, uint64 size);

    constructor(address _core, address _keeper) VeilDesk(_core, keccak256("WICKSHIELD")) {
        require(_keeper != address(0), "zero keeper");
        owner = msg.sender;
        keeper = _keeper;
    }

    function arm(externalEuint64 encTrigger, externalEuint64 encSize, bytes calldata proof) external {
        require(msg.sender == owner, "owner only");
        require(!armed, "already armed");
        _trigger = FHE.min(FHE.fromExternal(encTrigger, proof), FHE.asEuint64(1_000_000_000_000));
        _size = FHE.min(FHE.fromExternal(encSize, proof), FHE.asEuint64(1_000_000_000_000));
        FHE.allowThis(_trigger);
        FHE.allowThis(_size);
        armed = true;
        emit Armed(msg.sender);
    }

    /// @notice Keeper check against a public TWAP. Result handles become
    ///         publicly decryptable; the trigger handle never does.
    function check(uint64 publicTwap) external {
        // Only the designated keeper may submit the public TWAP: a
        // permissionless check lets anyone force triggered/not with a
        // fabricated price and permanently consume the one-shot check.
        require(msg.sender == keeper, "keeper only");
        require(publicTwap > 0, "zero twap");
        require(armed && !checked, "not armed or checked");
        checked = true;
        _triggered = FHE.le(FHE.asEuint64(publicTwap), _trigger);
        _openSize = FHE.select(_triggered, _size, FHE.asEuint64(0));
        FHE.allowThis(_triggered);
        FHE.allowThis(_openSize);
        FHE.makePubliclyDecryptable(_triggered);
        FHE.makePubliclyDecryptable(_openSize);
        emit Checked(publicTwap);
    }

    function resultHandles() external view returns (bytes32, bytes32) {
        return (FHE.toBytes32(_triggered), FHE.toBytes32(_openSize));
    }

    function execute(bytes calldata cleartexts, bytes calldata proof) external {
        require(checked && !executed, "not checked or executed");
        bytes32[] memory h = new bytes32[](2);
        h[0] = FHE.toBytes32(_triggered);
        h[1] = FHE.toBytes32(_openSize);
        FHE.checkSignatures(h, cleartexts, proof);
        (bool trig, uint64 size) = abi.decode(cleartexts, (bool, uint64));
        executed = true;
        wasTriggered = trig;
        executedSize = size;
        _audit(keccak256(abi.encode("wickshield", trig, size)));
        emit Executed(trig, size);
    }
}

/// @notice Private OTC block desk: maker seals size + limit price, taker
///         seals size + price. Match = taker size covers maker size AND
///         taker price is within maker limit, computed on ciphertext.
///         Only (matched, matchedSize) open; both limits stay sealed.
contract PrivateOTC is ZamaBscConfig, VeilDesk {
    address public immutable maker;
    uint256 public immutable expiry;
    bool public cancelled;
    address public taker;
    euint64 private _makerSize;
    euint64 private _makerLimit;
    ebool private _matched;
    euint64 private _matchedSize;
    bool public quoted;
    bool public answered;
    bool public settled;
    bool public wasMatched;
    uint64 public settledSize;

    event Quoted(address indexed maker);
    event Answered(address indexed taker);
    event Settled(bool matched, uint64 size);

    constructor(address _core, address _maker, uint256 _expiry) VeilDesk(_core, keccak256("OTC")) {
        require(_maker != address(0), "zero maker");
        require(_expiry > block.timestamp && _expiry <= block.timestamp + 365 days, "bad expiry");
        maker = _maker;
        expiry = _expiry;
    }

    function cancel() external {
        require(msg.sender == maker, "maker only");
        require(!answered && !cancelled, "cannot cancel");
        cancelled = true;
    }

    function quote(externalEuint64 encSize, externalEuint64 encLimit, bytes calldata proof) external {
        require(msg.sender == maker, "maker only");
        require(!quoted && !cancelled, "already quoted or cancelled");
        require(block.timestamp < expiry, "expired");
        quoted = true;
        _makerSize = FHE.min(FHE.fromExternal(encSize, proof), FHE.asEuint64(1_000_000_000_000));
        _makerLimit = FHE.min(FHE.fromExternal(encLimit, proof), FHE.asEuint64(1_000_000_000_000));
        FHE.allowThis(_makerSize);
        FHE.allowThis(_makerLimit);
        emit Quoted(msg.sender);
    }

    function answer(externalEuint64 encSize, externalEuint64 encPrice, bytes calldata proof) external {
        require(quoted && !answered && !cancelled, "no quote, answered or cancelled");
        require(block.timestamp < expiry, "expired");
        require(msg.sender != maker, "maker cannot answer own quote");
        answered = true;
        taker = msg.sender;
        euint64 takerSize = FHE.min(FHE.fromExternal(encSize, proof), FHE.asEuint64(1_000_000_000_000));
        euint64 takerPrice = FHE.min(FHE.fromExternal(encPrice, proof), FHE.asEuint64(1_000_000_000_000));
        ebool sizeOk = FHE.ge(takerSize, _makerSize);
        ebool priceOk = FHE.le(takerPrice, _makerLimit);
        _matched = FHE.and(sizeOk, priceOk);
        _matchedSize = FHE.select(_matched, _makerSize, FHE.asEuint64(0));
        FHE.allowThis(_matched);
        FHE.allowThis(_matchedSize);
        FHE.makePubliclyDecryptable(_matched);
        FHE.makePubliclyDecryptable(_matchedSize);
        emit Answered(msg.sender);
    }

    function resultHandles() external view returns (bytes32, bytes32) {
        return (FHE.toBytes32(_matched), FHE.toBytes32(_matchedSize));
    }

    function settle(bytes calldata cleartexts, bytes calldata proof) external {
        require(answered && !settled, "not answered or settled");
        bytes32[] memory h = new bytes32[](2);
        h[0] = FHE.toBytes32(_matched);
        h[1] = FHE.toBytes32(_matchedSize);
        FHE.checkSignatures(h, cleartexts, proof);
        (bool m, uint64 size) = abi.decode(cleartexts, (bool, uint64));
        settled = true;
        wasMatched = m;
        settledSize = size;
        _audit(keccak256(abi.encode("otc", m, size)));
        emit Settled(m, size);
    }
}

/// @notice Treasury spend cap: cap and cumulative spend stay encrypted.
///         Each proposal is checked on ciphertext; the cumulative total
///         only advances when the proposal fits. Only one bit opens.
contract TreasuryCap is ZamaBscConfig, VeilDesk {
    address public immutable admin;
    euint64 private _cap;
    euint64 private _spent;
    ebool private _within;
    bool public configured;
    bool public checked;
    bool public decided;
    bool public wasWithin;
    uint256 public proposalCount;

    event Configured(address indexed admin);
    event ProposalChecked(uint256 indexed n);
    event Decided(bool within);

    constructor(address _core) VeilDesk(_core, keccak256("TREASURY")) {
        admin = msg.sender;
    }

    function configure(externalEuint64 encCap, bytes calldata proof) external {
        require(msg.sender == admin, "admin only");
        require(!configured, "already configured");
        configured = true;
        _cap = FHE.min(FHE.fromExternal(encCap, proof), FHE.asEuint64(1_000_000_000_000_000));
        _spent = FHE.asEuint64(0);
        FHE.allowThis(_cap);
        FHE.allowThis(_spent);
        emit Configured(msg.sender);
    }

    function propose(externalEuint64 encAmount, bytes calldata proof) external {
        // Admin only: a permissionless propose lets anyone consume the
        // one-shot check with a huge amount and brick the desk.
        require(msg.sender == admin, "admin only");
        require(configured && !checked, "not configured or checked");
        require(proposalCount < 32, "proposal cap: bounds cap binary-search leakage");
        checked = true;
        proposalCount++;
        euint64 amount = FHE.fromExternal(encAmount, proof);
        // Overflow guard: amounts above the bound can never be "within",
        // so a wrapped euint64 sum cannot fake headroom.
        ebool amountBounded = FHE.le(amount, FHE.asEuint64(1_000_000_000_000_000));
        euint64 newSpent = FHE.add(_spent, FHE.min(amount, FHE.asEuint64(1_000_000_000_000_000)));
        _within = FHE.and(amountBounded, FHE.le(newSpent, _cap));
        _spent = FHE.select(_within, newSpent, _spent);
        FHE.allowThis(_within);
        FHE.allowThis(_spent);
        FHE.makePubliclyDecryptable(_within);
        emit ProposalChecked(proposalCount);
    }

    function resultHandles() external view returns (bytes32) {
        return FHE.toBytes32(_within);
    }

    function decide(bytes calldata cleartexts, bytes calldata proof) external {
        require(checked && !decided, "not checked or decided");
        bytes32[] memory h = new bytes32[](1);
        h[0] = FHE.toBytes32(_within);
        FHE.checkSignatures(h, cleartexts, proof);
        bool within = abi.decode(cleartexts, (bool));
        wasWithin = within;
        // Reset for the next proposal cycle; cumulative _spent persists.
        checked = false;
        decided = false;
        _audit(keccak256(abi.encode("treasury", within)));
        emit Decided(within);
    }
}

/// @notice Private credit vault: collateral + debt sealed. Health check
///         (collateral * 70 >= debt * 100, i.e. 70% LTV) runs on
///         ciphertext; only (eligible, borrowLimit) open.
contract PrivateCredit is ZamaBscConfig, VeilDesk {
    address public immutable borrower;
    ebool private _eligible;
    euint64 private _limit;
    bool public applied;
    bool public decided;
    bool public wasEligible;
    uint64 public borrowLimit;

    event Applied(address indexed borrower);
    event Decided(bool eligible, uint64 limit);

    constructor(address _core, address _borrower) VeilDesk(_core, keccak256("CREDIT")) {
        require(_borrower != address(0), "zero borrower");
        borrower = _borrower;
    }

    function applyForCredit(
        externalEuint64 encCollateral,
        externalEuint64 encDebt,
        bytes calldata proof
    ) external {
        require(msg.sender == borrower, "borrower only");
        require(!applied, "already applied");
        applied = true;
        // Cap before multiplying: collateral*70 must never wrap euint64.
        euint64 collateral = FHE.min(FHE.fromExternal(encCollateral, proof), FHE.asEuint64(1_000_000_000_000));
        euint64 debt = FHE.min(FHE.fromExternal(encDebt, proof), FHE.asEuint64(1_000_000_000_000));
        euint64 maxDebt = FHE.mul(collateral, FHE.asEuint64(70));
        euint64 debtScaled = FHE.mul(debt, FHE.asEuint64(100));
        _eligible = FHE.ge(maxDebt, debtScaled);
        // Bucketed limit (scaled x100): opening the exact limit would let
        // anyone back-compute collateral = limit / 0.7. Only the largest
        // standard bucket at or below the true limit opens.
        euint64 bucket = FHE.asEuint64(0);
        bucket = FHE.select(FHE.ge(maxDebt, FHE.asEuint64(10_000)), FHE.asEuint64(10_000), bucket);
        bucket = FHE.select(FHE.ge(maxDebt, FHE.asEuint64(50_000)), FHE.asEuint64(50_000), bucket);
        bucket = FHE.select(FHE.ge(maxDebt, FHE.asEuint64(100_000)), FHE.asEuint64(100_000), bucket);
        bucket = FHE.select(FHE.ge(maxDebt, FHE.asEuint64(500_000)), FHE.asEuint64(500_000), bucket);
        bucket = FHE.select(FHE.ge(maxDebt, FHE.asEuint64(1_000_000)), FHE.asEuint64(1_000_000), bucket);
        bucket = FHE.select(FHE.ge(maxDebt, FHE.asEuint64(2_500_000)), FHE.asEuint64(2_500_000), bucket);
        bucket = FHE.select(FHE.ge(maxDebt, FHE.asEuint64(5_000_000)), FHE.asEuint64(5_000_000), bucket);
        bucket = FHE.select(FHE.ge(maxDebt, FHE.asEuint64(10_000_000)), FHE.asEuint64(10_000_000), bucket);
        _limit = FHE.select(_eligible, bucket, FHE.asEuint64(0));
        FHE.allowThis(_eligible);
        FHE.allowThis(_limit);
        FHE.makePubliclyDecryptable(_eligible);
        FHE.makePubliclyDecryptable(_limit);
        emit Applied(msg.sender);
    }

    function resultHandles() external view returns (bytes32, bytes32) {
        return (FHE.toBytes32(_eligible), FHE.toBytes32(_limit));
    }

    function decide(bytes calldata cleartexts, bytes calldata proof) external {
        require(applied && !decided, "not applied or decided");
        bytes32[] memory h = new bytes32[](2);
        h[0] = FHE.toBytes32(_eligible);
        h[1] = FHE.toBytes32(_limit);
        FHE.checkSignatures(h, cleartexts, proof);
        (bool e, uint64 limit) = abi.decode(cleartexts, (bool, uint64));
        decided = true;
        wasEligible = e;
        borrowLimit = limit;
        _audit(keccak256(abi.encode("credit", e, limit)));
        emit Decided(e, limit);
    }
}

/// @notice Private governor: weighted ballots sealed, tallies accumulate
///         on ciphertext. Closing opens only the two totals — individual
///         weights and choices are never decryptable.
contract PrivateGovernor is ZamaBscConfig, VeilDesk {
    address public immutable creator;
    string public proposal;
    uint256 public immutable deadline;
    euint64 private _forVotes;
    euint64 private _againstVotes;
    mapping(address => bool) public hasVoted;
    uint256 public voterCount;
    bool public closed;
    bool public tallied;
    uint64 public forTotal;
    uint64 public againstTotal;

    event Voted(address indexed voter);
    event Closed(uint256 voterCount);
    event Tallied(uint64 forTotal, uint64 againstTotal);

    constructor(address _core, string memory _proposal, uint256 _deadline)
        VeilDesk(_core, keccak256("GOVERNOR"))
    {
        require(_deadline > block.timestamp && _deadline <= block.timestamp + 365 days, "bad deadline");
        creator = msg.sender;
        proposal = _proposal;
        deadline = _deadline;
        _forVotes = FHE.asEuint64(0);
        _againstVotes = FHE.asEuint64(0);
        FHE.allowThis(_forVotes);
        FHE.allowThis(_againstVotes);
    }

    /// @param encSupport encrypted direction (true = for, false = against);
    ///        direction and weight both arrive as ciphertext, so calldata
    ///        reveals neither how nor how much anyone voted
    function vote(externalEbool encSupport, externalEuint64 encWeight, bytes calldata proof) external {
        require(block.timestamp < deadline, "voting closed");
        require(voterCount < 1000, "voter cap");
        require(!hasVoted[msg.sender], "already voted");
        hasVoted[msg.sender] = true;
        voterCount++;
        ebool isFor = FHE.fromExternal(encSupport, proof);
        euint64 weight = FHE.min(FHE.fromExternal(encWeight, proof), FHE.asEuint64(1_000_000));
        _forVotes = FHE.add(_forVotes, FHE.select(isFor, weight, FHE.asEuint64(0)));
        _againstVotes = FHE.add(_againstVotes, FHE.select(isFor, FHE.asEuint64(0), weight));
        FHE.allowThis(_forVotes);
        FHE.allowThis(_againstVotes);
        emit Voted(msg.sender);
    }

    function close() external {
        require(block.timestamp >= deadline, "too early");
        require(!closed, "already closed");
        // Minimum anonymity set: with 1-2 voters, totals reveal the other
        // voter's weight/direction to each participant.
        require(voterCount >= 3, "need at least 3 voters");
        closed = true;
        FHE.makePubliclyDecryptable(_forVotes);
        FHE.makePubliclyDecryptable(_againstVotes);
        emit Closed(voterCount);
    }

    function resultHandles() external view returns (bytes32, bytes32) {
        return (FHE.toBytes32(_forVotes), FHE.toBytes32(_againstVotes));
    }

    function tally(bytes calldata cleartexts, bytes calldata proof) external {
        require(closed && !tallied, "not closed or tallied");
        bytes32[] memory h = new bytes32[](2);
        h[0] = FHE.toBytes32(_forVotes);
        h[1] = FHE.toBytes32(_againstVotes);
        FHE.checkSignatures(h, cleartexts, proof);
        (uint64 f, uint64 a) = abi.decode(cleartexts, (uint64, uint64));
        tallied = true;
        forTotal = f;
        againstTotal = a;
        _audit(keccak256(abi.encode("governor", f, a)));
        emit Tallied(f, a);
    }
}
