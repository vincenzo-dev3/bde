// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title BalloonGame - A balloon pumping game with Base sub account support
/// @notice Players pay an entry fee in USDC and attempt to pump a balloon across
/// multiple rounds while banking points before the balloon pops.
contract BalloonGame is ReentrancyGuard, Ownable {
    using SafeERC20 for IERC20;

    /// @notice Address of the USDC token on Base Sepolia.
    IERC20 public immutable usdcToken;

    /// @notice Entry fee required to start a game (0.1 USDC with 6 decimals).
    uint256 public constant ENTRY_FEE = 100_000;

    /// @notice Total number of rounds per game.
    uint256 public constant MAX_ROUNDS = 5;

    /// @notice Maximum number of pumps allowed in a round before the balloon certainly pops.
    uint256 public constant MAX_PUMPS_PER_ROUND = 9;

    /// @notice Game state tracked per player.
    struct GameState {
        uint256 currentRound;
        uint256 pumpCount;
        uint256 score;
        bool isActive;
        uint256 startedAtBlock;
    }

    /// @notice Configuration for authorized sub-account spend permissions.
    struct SpendPermission {
        uint256 allowance;
        bool enabled;
    }

    /// @dev Mapping of player -> current game state.
    mapping(address => GameState) public games;

    /// @dev Mapping of player -> highest score achieved.
    mapping(address => uint256) public highScores;

    /// @dev Mapping of player -> authorized sub accounts.
    mapping(address => mapping(address => bool)) private _authorizedSubAccounts;

    /// @dev Mapping of player -> (sub account -> spend permission).
    mapping(address => mapping(address => SpendPermission)) private _spendPermissions;

    /// @notice Emitted when a game is started.
    event GameStarted(address indexed player, address indexed executor, uint256 entryFee);

    /// @notice Emitted when a balloon is pumped without popping.
    event BalloonPumped(
        address indexed player,
        uint256 round,
        uint256 pumpCount,
        uint256 pumpPoints
    );

    /// @notice Emitted when a player banks their round points.
    event PointsCollected(
        address indexed player,
        uint256 round,
        uint256 roundPoints,
        uint256 totalScore
    );

    /// @notice Emitted when the balloon pops.
    event BalloonPopped(address indexed player, uint256 round, uint256 lostPoints);

    /// @notice Emitted when a game completes.
    event GameCompleted(address indexed player, uint256 finalScore);

    /// @notice Emitted when a player achieves a new high score.
    event HighScoreUpdated(address indexed player, uint256 newHighScore);

    /// @notice Emitted when a sub account authorization changes.
    event SubAccountAuthorizationUpdated(
        address indexed player,
        address indexed subAccount,
        bool isAuthorized
    );

    /// @notice Emitted when spend permissions are configured.
    event SpendPermissionUpdated(
        address indexed player,
        address indexed subAccount,
        uint256 allowance,
        bool enabled
    );

    /// @notice Emitted when an unused entry fee is refunded.
    event EntryFeeRefunded(address indexed player, uint256 amount);

    /// @param _usdcToken Address of the USDC contract.
    constructor(address _usdcToken) Ownable(msg.sender) {
        require(_usdcToken != address(0), "BalloonGame: invalid USDC token");
        usdcToken = IERC20(_usdcToken);
    }

    // ------------------------------------------------------------------
    // Player & Sub Account Management
    // ------------------------------------------------------------------

    /// @notice Authorize or revoke a sub account to act on behalf of the caller.
    function setSubAccountAuthorization(address subAccount, bool isAuthorized) external {
        require(subAccount != address(0), "BalloonGame: invalid sub account");
        _authorizedSubAccounts[msg.sender][subAccount] = isAuthorized;
        emit SubAccountAuthorizationUpdated(msg.sender, subAccount, isAuthorized);
    }

    /// @notice Configure a spend permission for a sub account.
    /// @dev Spend permissions act as an on-chain allowance tracker for automated gameplay.
    function configureSpendPermission(
        address subAccount,
        uint256 allowance,
        bool enabled
    ) external {
        require(subAccount != address(0), "BalloonGame: invalid sub account");
        _spendPermissions[msg.sender][subAccount] = SpendPermission({allowance: allowance, enabled: enabled});
        emit SpendPermissionUpdated(msg.sender, subAccount, allowance, enabled);
    }

    /// @notice Returns whether a sub account is authorized for a player.
    function isSubAccountAuthorized(address player, address subAccount) external view returns (bool) {
        return _authorizedSubAccounts[player][subAccount];
    }

    /// @notice Returns the spend permission for a given player/sub account pair.
    function getSpendPermission(address player, address subAccount)
        external
        view
        returns (uint256 allowance, bool enabled)
    {
        SpendPermission memory permission = _spendPermissions[player][subAccount];
        return (permission.allowance, permission.enabled);
    }

    // ------------------------------------------------------------------
    // Game Lifecycle
    // ------------------------------------------------------------------

    /// @notice Start a new game for the caller.
    function startGame() external nonReentrant {
        _startGame(msg.sender, msg.sender);
    }

    /// @notice Start a new game on behalf of a player via an authorized sub account.
    function startGameFor(address player) external nonReentrant {
        _requireAuthorized(player, msg.sender);
        _startGame(player, msg.sender);
    }

    /// @notice Pump the balloon for the caller.
    function pumpBalloon() external nonReentrant {
        _pumpBalloon(msg.sender, msg.sender);
    }

    /// @notice Pump the balloon on behalf of a player via an authorized sub account.
    function pumpBalloonFor(address player) external nonReentrant {
        _requireActiveGame(player);
        _requireAuthorized(player, msg.sender);
        _pumpBalloon(player, msg.sender);
    }

    /// @notice Collect points for the caller.
    function collectPoints() external nonReentrant {
        _collectPoints(msg.sender, msg.sender);
    }

    /// @notice Collect points on behalf of a player via an authorized sub account.
    function collectPointsFor(address player) external nonReentrant {
        _requireActiveGame(player);
        _requireAuthorized(player, msg.sender);
        _collectPoints(player, msg.sender);
    }

    /// @notice Forfeit the current game for the caller. Refunds the entry fee if no pumps were made.
    function forfeitGame() external nonReentrant {
        _forfeitGame(msg.sender, msg.sender);
    }

    /// @notice Forfeit a game on behalf of a player via an authorized sub account.
    function forfeitGameFor(address player) external nonReentrant {
        _requireActiveGame(player);
        _requireAuthorized(player, msg.sender);
        _forfeitGame(player, msg.sender);
    }

    /// @notice Owner can withdraw accumulated USDC fees.
    function withdrawFees(address to, uint256 amount) external onlyOwner {
        require(to != address(0), "BalloonGame: invalid recipient");
        require(amount > 0, "BalloonGame: invalid amount");
        usdcToken.safeTransfer(to, amount);
    }

    // ------------------------------------------------------------------
    // View helpers
    // ------------------------------------------------------------------

    /// @notice Helper to obtain the total points for a specific pump number.
    function calculatePoints(uint256 pumpNumber) public pure returns (uint256) {
        if (pumpNumber == 0) return 0;
        if (pumpNumber == 1) return 10;
        if (pumpNumber == 2) return 25;
        if (pumpNumber == 3) return 50;
        if (pumpNumber == 4) return 80;
        if (pumpNumber == 5) return 115;
        if (pumpNumber == 6) return 155;
        if (pumpNumber == 7) return 200;
        if (pumpNumber == 8) return 250;
        if (pumpNumber == 9) return 305;
        return 305 + (pumpNumber - 9) * 60;
    }

    /// @notice Returns the pop chance denominator for a given pump count.
    /// @dev After the third pump the balloon can pop with probability 1/(10 - pumpCount).
    function calculatePopChance(uint256 pumpCount) public pure returns (uint256) {
        if (pumpCount < 3) return 0;
        uint256 denominator = 10 - pumpCount;
        if (denominator <= 1) {
            return 1;
        }
        return denominator;
    }

    /// @notice Returns the total round score for a given number of pumps.
    function calculateRoundScore(uint256 pumpCount) public pure returns (uint256 totalScore) {
        for (uint256 i = 1; i <= pumpCount; i++) {
            totalScore += calculatePoints(i);
        }
    }

    // ------------------------------------------------------------------
    // Internal logic
    // ------------------------------------------------------------------

    function _startGame(address player, address executor) private {
        GameState storage game = games[player];
        require(!game.isActive, "BalloonGame: game already active");

        if (executor != player) {
            _consumeSpendPermission(player, executor, ENTRY_FEE);
        }

        usdcToken.safeTransferFrom(player, address(this), ENTRY_FEE);

        games[player] = GameState({
            currentRound: 1,
            pumpCount: 0,
            score: 0,
            isActive: true,
            startedAtBlock: block.number
        });

        emit GameStarted(player, executor, ENTRY_FEE);
    }

    function _pumpBalloon(address player, address /*executor*/ ) private {
        GameState storage game = games[player];
        _requireActiveGame(player);

        require(game.pumpCount < MAX_PUMPS_PER_ROUND, "BalloonGame: pump limit reached");

        game.pumpCount += 1;
        uint256 pumpPoints = calculatePoints(game.pumpCount);

        if (_shouldPop(player, game)) {
            uint256 lostPoints = calculateRoundScore(game.pumpCount);
            emit BalloonPopped(player, game.currentRound, lostPoints);

            game.pumpCount = 0;
            _advanceRound(player, game);
            return;
        }

        emit BalloonPumped(player, game.currentRound, game.pumpCount, pumpPoints);
    }

    function _collectPoints(address player, address /*executor*/ ) private {
        GameState storage game = games[player];
        _requireActiveGame(player);
        require(game.pumpCount > 0, "BalloonGame: no points to collect");

        uint256 roundScore = calculateRoundScore(game.pumpCount);
        game.score += roundScore;

        emit PointsCollected(player, game.currentRound, roundScore, game.score);

        game.pumpCount = 0;
        _advanceRound(player, game);
    }

    function _forfeitGame(address player, address /*executor*/ ) private {
        GameState storage game = games[player];
        _requireActiveGame(player);

        bool refund = (game.currentRound == 1 && game.pumpCount == 0 && game.score == 0);

        uint256 finalScore = game.score;
        game.isActive = false;

        emit GameCompleted(player, finalScore);

        if (refund) {
            usdcToken.safeTransfer(player, ENTRY_FEE);
            emit EntryFeeRefunded(player, ENTRY_FEE);
        }
    }

    function _advanceRound(address player, GameState storage game) private {
        game.currentRound += 1;
        if (game.currentRound > MAX_ROUNDS) {
            _endGame(player, game);
        }
    }

    function _endGame(address player, GameState storage game) private {
        uint256 finalScore = game.score;
        game.isActive = false;

        emit GameCompleted(player, finalScore);

        if (finalScore > highScores[player]) {
            highScores[player] = finalScore;
            emit HighScoreUpdated(player, finalScore);
        }
    }

    function _shouldPop(address player, GameState storage game) private view returns (bool) {
        uint256 denominator = calculatePopChance(game.pumpCount);
        if (denominator == 0) {
            return false;
        }
        if (denominator == 1) {
            return true;
        }

        uint256 random = uint256(
            keccak256(
                abi.encodePacked(
                    blockhash(block.number - 1),
                    player,
                    game.currentRound,
                    game.pumpCount,
                    block.timestamp
                )
            )
        ) % denominator;

        return random == 0;
    }

    function _consumeSpendPermission(address player, address executor, uint256 amount) private {
        SpendPermission storage permission = _spendPermissions[player][executor];
        require(permission.enabled, "BalloonGame: spend permission disabled");
        require(permission.allowance >= amount, "BalloonGame: spend allowance exceeded");
        permission.allowance -= amount;
        emit SpendPermissionUpdated(player, executor, permission.allowance, permission.enabled);
    }

    function _requireAuthorized(address player, address executor) private view {
        require(
            executor == player || _authorizedSubAccounts[player][executor],
            "BalloonGame: unauthorized sub account"
        );
    }

    function _requireActiveGame(address player) private view {
        require(games[player].isActive, "BalloonGame: no active game");
    }
}
