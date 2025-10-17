# Balloon Game Deployment Guide

## Prerequisites

1. **Node.js and npm** installed (v20+)
2. **Wallet with Base Sepolia ETH**
   - Get testnet ETH from: https://docs.base.org/tools/network-faucets
3. **Base Sepolia USDC** for testing
   - Contract: `0x036CbD53842c5426634e7929541eC2318f3dCF7e`

## Installation

```bash
npm install
```

## Configuration

1. Copy the example environment file:

```bash
cp .env.example .env
```

2. Edit `.env` and add your configuration:

```env
BASE_SEPOLIA_RPC_URL=https://sepolia.base.org
PRIVATE_KEY=your_private_key_here
BASESCAN_API_KEY=your_basescan_api_key_here
```

⚠️ **Security Note**: Never commit your `.env` file or share your private key!

## Compilation

Compile the smart contracts:

```bash
npm run compile
```

## Testing

Run the test suite:

```bash
npm test
```

### Test Coverage

The test suite includes:
- ✅ Game lifecycle (start, pump, collect, forfeit)
- ✅ Pop mechanics and probability
- ✅ Point calculation and scoring
- ✅ Sub account authorization
- ✅ Spend permissions
- ✅ Gas optimization verification (<100k per transaction)
- ✅ USDC payment handling
- ✅ Concurrent games
- ✅ Owner controls

## Deployment to Base Sepolia

### Step 1: Fund Your Wallet

Ensure your wallet has Base Sepolia ETH:
- Visit: https://docs.base.org/tools/network-faucets
- Request testnet ETH

### Step 2: Deploy Contract

```bash
npm run deploy
```

This will:
1. Deploy the BalloonGame contract to Base Sepolia
2. Output the deployed contract address
3. Display configuration details

### Step 3: Verify Contract (Optional)

After deployment, verify your contract on Basescan:

```bash
npx hardhat verify --network baseSepolia <CONTRACT_ADDRESS> 0x036CbD53842c5426634e7929541eC2318f3dCF7e
```

## Post-Deployment Setup

### For Players

1. **Get USDC Tokens**
   - You'll need USDC on Base Sepolia for the entry fee
   - Contract: `0x036CbD53842c5426634e7929541eC2318f3dCF7e`

2. **Approve USDC Spending**
   ```javascript
   await usdcToken.approve(balloonGameAddress, 100_000);
   ```

3. **Start Playing**
   ```javascript
   await balloonGame.startGame();
   ```

### For Sub Account Integration

#### Step 1: Setup Base Account SDK

Follow the official guide:
- https://docs.base.org/base-account/

#### Step 2: Create Sub Accounts

Create sub accounts for your users following:
- https://docs.base.org/base-account/improve-ux/sub-accounts

#### Step 3: Configure Spend Permissions

```javascript
// Authorize sub account
await balloonGame.setSubAccountAuthorization(subAccountAddress, true);

// Configure spend permissions (5 games worth)
await balloonGame.configureSpendPermission(
  subAccountAddress,
  500_000, // 0.5 USDC
  true
);

// Approve USDC from main account
await usdcToken.approve(balloonGameAddress, 500_000);
```

#### Step 4: Zero-Popup Gameplay

Now the sub account can play without popups:

```javascript
// Sub account starts game (no wallet popup!)
await balloonGame.connect(subAccount).startGameFor(playerAddress);

// Sub account pumps balloon
await balloonGame.connect(subAccount).pumpBalloonFor(playerAddress);

// Sub account collects points
await balloonGame.connect(subAccount).collectPointsFor(playerAddress);
```

## Network Information

### Base Sepolia Testnet

- **Chain ID**: 84532
- **RPC URL**: https://sepolia.base.org
- **Block Explorer**: https://sepolia.basescan.org/
- **USDC Contract**: 0x036CbD53842c5426634e7929541eC2318f3dCF7e

### Gas Estimates

- Start Game: ~130k gas
- Pump Balloon: ~46k gas ✅ (<100k target)
- Collect Points: ~50k gas ✅ (<100k target)
- Forfeit: ~43k gas

## Game Mechanics Summary

### Entry Fee
- 0.1 USDC (100,000 with 6 decimals)

### Rounds
- 5 rounds per game
- Each round can have multiple pumps

### Point System
- Pump 1: 10 points
- Pump 2: 25 points
- Pump 3: 50 points
- Pump 4: 80 points
- Pump 5: 115 points
- Pump 6: 155 points
- Pump 7: 200 points
- Pump 8: 250 points
- Pump 9: 305 points

### Pop Probability
- Pumps 1-2: 0% chance
- Pump 3: ~14% chance (1/7)
- Pump 4: ~17% chance (1/6)
- Pump 5: ~20% chance (1/5)
- Pump 6: ~25% chance (1/4)
- Pump 7: ~33% chance (1/3)
- Pump 8: ~50% chance (1/2)
- Pump 9+: ~100% chance

### Strategy
- **Conservative**: Pump 1-2 times per round for guaranteed points
- **Moderate**: Pump 3-4 times for higher scores with acceptable risk
- **Aggressive**: Pump 5+ times for maximum points but high pop risk

## Contract Functions Reference

### Player Functions
- `startGame()` - Pay entry fee and start new game
- `pumpBalloon()` - Pump balloon (risk pop for higher points)
- `collectPoints()` - Bank points and advance to next round
- `forfeitGame()` - Quit game (refund if no pumps made)

### Sub Account Functions
- `startGameFor(address)` - Start game for player
- `pumpBalloonFor(address)` - Pump for player
- `collectPointsFor(address)` - Collect for player
- `forfeitGameFor(address)` - Forfeit for player

### Management Functions
- `setSubAccountAuthorization(address, bool)` - Authorize sub account
- `configureSpendPermission(address, uint256, bool)` - Set spend limits
- `withdrawFees(address, uint256)` - Owner withdraws fees

### View Functions
- `games(address)` - Get game state
- `highScores(address)` - Get player high score
- `calculatePoints(uint256)` - Calculate points for pump number
- `calculatePopChance(uint256)` - Get pop denominator
- `calculateRoundScore(uint256)` - Get total score for pumps
- `isSubAccountAuthorized(address, address)` - Check authorization
- `getSpendPermission(address, address)` - Check spend permission

## Troubleshooting

### "Insufficient balance" Error
- Ensure you have enough USDC approved
- Check USDC balance: `await usdcToken.balanceOf(yourAddress)`

### "Game already active" Error
- Complete or forfeit your current game first
- Check game state: `await balloonGame.games(yourAddress)`

### "Unauthorized sub account" Error
- Verify sub account is authorized
- Call `setSubAccountAuthorization(subAccount, true)`

### "Spend permission disabled" Error
- Enable spend permissions with `configureSpendPermission()`
- Ensure allowance is sufficient

### Deployment Failed
- Check you have enough Base Sepolia ETH
- Verify RPC URL is correct
- Ensure private key is set in `.env`

## Security Considerations

✅ **ReentrancyGuard**: All state-changing functions protected
✅ **SafeERC20**: Secure token transfers
✅ **Ownable**: Protected admin functions
✅ **Authorization Checks**: Sub account validation
✅ **Spend Limits**: Configurable allowances

## Support

For issues or questions:
- Base Documentation: https://docs.base.org/
- Base Account SDK: https://docs.base.org/base-account/
- OpenZeppelin Docs: https://docs.openzeppelin.com/

## License

MIT
