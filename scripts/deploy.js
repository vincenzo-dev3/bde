const hre = require("hardhat");

async function main() {
  console.log("Deploying BalloonGame to Base Sepolia...");

  const USDC_ADDRESS = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";

  const [deployer] = await hre.ethers.getSigners();
  console.log("Deploying contracts with account:", deployer.address);

  const balance = await hre.ethers.provider.getBalance(deployer.address);
  console.log("Account balance:", hre.ethers.formatEther(balance), "ETH");

  const BalloonGame = await hre.ethers.getContractFactory("BalloonGame");
  const balloonGame = await BalloonGame.deploy(USDC_ADDRESS);

  await balloonGame.waitForDeployment();

  const contractAddress = await balloonGame.getAddress();
  console.log("BalloonGame deployed to:", contractAddress);
  
  console.log("\nContract Configuration:");
  console.log("- Network: Base Sepolia (Chain ID: 84532)");
  console.log("- USDC Token:", USDC_ADDRESS);
  console.log("- Entry Fee:", await balloonGame.ENTRY_FEE(), "USDC (0.1 USDC with 6 decimals)");
  console.log("- Max Rounds:", await balloonGame.MAX_ROUNDS());
  
  console.log("\nDeployment Summary:");
  console.log("===================");
  console.log("Contract Address:", contractAddress);
  console.log("Network: Base Sepolia");
  console.log("Chain ID: 84532");
  console.log("RPC URL: https://sepolia.base.org");
  console.log("Block Explorer: https://sepolia.basescan.org/address/" + contractAddress);
  
  console.log("\nTo verify the contract, run:");
  console.log(`npx hardhat verify --network baseSepolia ${contractAddress} ${USDC_ADDRESS}`);
  
  console.log("\nNext Steps for Sub Account Integration:");
  console.log("1. Setup Base Account SDK: https://docs.base.org/base-account/");
  console.log("2. Create sub accounts for users");
  console.log("3. Grant spend permissions for USDC token");
  console.log("4. Configure spend limits and allowances");
  console.log("5. Enable transaction batching for better UX");
  
  console.log("\nTo get testnet USDC:");
  console.log("- Visit: https://docs.base.org/tools/network-faucets");
  console.log("- USDC Sepolia contract:", USDC_ADDRESS);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
