# Balloon Game Smart Contract

A blockchain-based balloon pumping game designed for Base Sepolia testnet with native support for Base sub accounts. This contract enables zero-popup gaming experiences through spend permissions and sub-account authorization.

## Overview

Players compete to pump a virtual balloon across 5 rounds without popping it. The more times you pump in a round, the higher your score but also the greater the risk of the balloon popping. Players must decide when to bank their points or risk pumping further.

## Key Features

### Core Gameplay
- **Entry Fee**: 0.1 USDC (100,000 with 6 decimals)
- **5 Rounds**: Complete all 5 rounds to finish a game
- **Risk/Reward**: Points increase with each pump, but so does pop probability
- **Strategic Decisions**: Pump more for higher scores or bank points to secure them
- **Leaderboard**: Track high scores for each player

### Base Sub Account Integration
- **Zero Popup Gaming**: Transactions execute automatically through sub accounts
- **Spend Permissions**: Configure allowances for automated gameplay
- **Authorization System**: Players authorize sub accounts to act on their behalf
- **Gasless UX**: Sub accounts handle transaction signing without wallet popups

## Game Mechanics

### Point System
- Pump 1: 10 points
- Pump 2: 25 points
- Pump 3: 50 points
- Pump 4: 80 points
- Pump 5: 115 points
- And so on...

### Pop Probability
- Pumps 1-2: 0% chance to pop
- Pump 3+: Probability = 1 / (10 - pumpCount)
  - Pump 3: ~14% (1/7)
  - Pump 4: ~17% (1/6)
  - Pump 5: ~20% (1/5)
  - Pump 6: ~25% (1/4)
  - Pump 7: ~33% (1/3)
  - Pump 8: ~50% (1/2)
  - Pump 9+: ~100%

## Network Configuration

### Base Sepolia Testnet
- **Chain ID**: 84532
- **RPC URL**: https://sepolia.base.org
- **USDC Contract**: 0x036CbD53842c5426634e7929541eC2318f3dCF7e
- **Block Explorer**: https://sepolia.basescan.org/

## Installation

```bash
# Install dependencies
npm install

# Compile contracts
npm run compile

# Run tests
npm test
```

## Environment Setup

Create a `.env` file based on `.env.example`:

```env
BASE_SEPOLIA_RPC_URL=https://sepolia.base.org
PRIVATE_KEY=your_private_key_here
BASESCAN_API_KEY=your_basescan_api_key_here
```

## Deployment

```bash
# Deploy to Base Sepolia
npm run deploy

# Or use hardhat directly
npx hardhat run scripts/deploy.js --network baseSepolia
```

## Usage

### Direct Gameplay (With Wallet Popups)

```javascript
// Approve USDC spending
await usdcToken.approve(balloonGameAddress, ENTRY_FEE);

// Start a game
await balloonGame.startGame();

// Pump the balloon
await balloonGame.pumpBalloon();

// Collect points (banks your score and advances to next round)
await balloonGame.collectPoints();

// Or forfeit
await balloonGame.forfeitGame();
```

### Sub Account Gameplay (Zero Popups)

```javascript
// Step 1: Authorize a sub account
await balloonGame.setSubAccountAuthorization(subAccountAddress, true);

// Step 2: Configure spend permissions
await balloonGame.configureSpendPermission(
  subAccountAddress,
  500_000, // Allow 5 games worth of USDC
  true
);

// Step 3: Approve USDC from main account
await usdcToken.approve(balloonGameAddress, ENTRY_FEE * 5);

// Step 4: Sub account can now play on your behalf (no popups!)
await balloonGame.connect(subAccount).startGameFor(playerAddress);
await balloonGame.connect(subAccount).pumpBalloonFor(playerAddress);
await balloonGame.connect(subAccount).collectPointsFor(playerAddress);
```

## Smart Contract Functions

### Player Functions
- `startGame()` - Start a new game
- `pumpBalloon()` - Pump the balloon
- `collectPoints()` - Bank points and advance to next round
- `forfeitGame()` - Quit current game (refunds if no pumps made)

### Sub Account Functions
- `startGameFor(address player)` - Start game on behalf of player
- `pumpBalloonFor(address player)` - Pump on behalf of player
- `collectPointsFor(address player)` - Collect points on behalf of player
- `forfeitGameFor(address player)` - Forfeit on behalf of player

### Management Functions
- `setSubAccountAuthorization(address subAccount, bool isAuthorized)` - Authorize sub account
- `configureSpendPermission(address subAccount, uint256 allowance, bool enabled)` - Set spend limits

### View Functions
- `getGameState(address player)` - Get current game state (superseded by direct access via `games(address)`)
- `calculatePoints(uint256 pumpNumber)` - Get points for a specific pump
- `calculatePopChance(uint256 pumpCount)` - Get pop probability denominator
- `calculateRoundScore(uint256 pumpCount)` - Get total score for a number of pumps
- `isSubAccountAuthorized(address player, address subAccount)` - Check authorization
- `getSpendPermission(address player, address subAccount)` - Check spend permission

## Gas Optimization

The contract is optimized for low gas costs:
- Pump action: < 100k gas
- Collect action: < 100k gas
- Start game: ~150k gas

Perfect for mobile gaming on Base!

## Testing

The test suite includes:
- Complete game flow tests
- Pop mechanics verification
- Sub account integration tests
- Gas optimization checks
- USDC payment scenarios
- Concurrent game handling

```bash
npm test
```

## Base Sub Account Resources

- **Base Account SDK**: https://docs.base.org/base-account/
- **Sub Accounts Guide**: https://docs.base.org/base-account/improve-ux/sub-accounts
- **Spend Permissions**: https://docs.base.org/base-account/improve-ux/spend-permissions
- **Network Faucets**: https://docs.base.org/tools/network-faucets

## Security Features

- ✅ ReentrancyGuard protection on all state-changing functions
- ✅ SafeERC20 for secure token transfers
- ✅ Ownable for admin functions
- ✅ Authorization checks for sub accounts
- ✅ Spend permission limits

## License

MIT

## Contributing

Contributions are welcome! Please open an issue or submit a pull request.
