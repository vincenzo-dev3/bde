const { expect } = require("chai");
const { ethers } = require("hardhat");

const ENTRY_FEE = 100_000n;
const EXTRA_ALLOWANCE = ENTRY_FEE * 5n;

describe("BalloonGame", function () {
  let deployer;
  let player;
  let subAccount;
  let otherPlayer;
  let treasury;
  let balloonGame;
  let usdc;
  let gameAddress;

  beforeEach(async function () {
    [deployer, player, subAccount, otherPlayer, treasury] = await ethers.getSigners();

    const MockERC20 = await ethers.getContractFactory("MockERC20");
    usdc = await MockERC20.deploy("USD Coin", "USDC", 6);
    await usdc.waitForDeployment();

    const BalloonGame = await ethers.getContractFactory("BalloonGame");
    balloonGame = await BalloonGame.deploy(await usdc.getAddress());
    await balloonGame.waitForDeployment();

    gameAddress = await balloonGame.getAddress();

    await usdc.mint(player.address, EXTRA_ALLOWANCE);
    await usdc.mint(otherPlayer.address, EXTRA_ALLOWANCE);
  });

  async function approveEntryFee(signer, allowance = ENTRY_FEE) {
    await usdc.connect(signer).approve(gameAddress, allowance);
  }

  async function startGameWithApproval(signer) {
    await approveEntryFee(signer);
    await expect(balloonGame.connect(signer).startGame())
      .to.emit(balloonGame, "GameStarted")
      .withArgs(signer.address, signer.address, ENTRY_FEE);
  }

  describe("Deployment", function () {
    it("sets the correct USDC token", async function () {
      expect(await balloonGame.usdcToken()).to.equal(await usdc.getAddress());
    });

    it("assigns the deployer as owner", async function () {
      expect(await balloonGame.owner()).to.equal(deployer.address);
    });
  });

  describe("Game lifecycle", function () {
    it("starts a game after approving the entry fee", async function () {
      await startGameWithApproval(player);

      const state = await balloonGame.games(player.address);
      expect(state.isActive).to.equal(true);
      expect(state.currentRound).to.equal(1);
      expect(state.pumpCount).to.equal(0);
      expect(state.score).to.equal(0);

      const contractBalance = await usdc.balanceOf(gameAddress);
      expect(contractBalance).to.equal(ENTRY_FEE);
    });

    it("reverts when starting a game without approval", async function () {
      await expect(balloonGame.connect(player).startGame()).to.be.reverted;
    });

    it("prevents starting a new game while one is active", async function () {
      await startGameWithApproval(player);
      await approveEntryFee(player);
      await expect(balloonGame.connect(player).startGame()).to.be.revertedWith(
        "BalloonGame: game already active"
      );
    });

    it("allows pumping the balloon and increases pump count", async function () {
      await startGameWithApproval(player);

      await expect(balloonGame.connect(player).pumpBalloon())
        .to.emit(balloonGame, "BalloonPumped")
        .withArgs(player.address, 1, 1, await balloonGame.calculatePoints(1));

      const state = await balloonGame.games(player.address);
      expect(state.pumpCount).to.equal(1);
    });

    it("eventually pops the balloon within a round", async function () {
      await startGameWithApproval(player);

      let popped = false;
      let pumpCountThisRound = 0;

      for (let attempt = 0; attempt < 12 && !popped; attempt++) {
        pumpCountThisRound += 1;

        const tx = await balloonGame.connect(player).pumpBalloon();
        const receipt = await tx.wait();

        const popEvent = receipt.logs.find(
          (log) => log.fragment && log.fragment.name === "BalloonPopped"
        );

        if (popEvent) {
          popped = true;
          const expectedScore = await balloonGame.calculateRoundScore(pumpCountThisRound);
          expect(popEvent.args.player).to.equal(player.address);
          expect(popEvent.args.round).to.equal(1);
          expect(popEvent.args.lostPoints).to.equal(expectedScore);
        }
      }

      expect(popped).to.equal(true);

      const state = await balloonGame.games(player.address);
      expect(state.pumpCount).to.equal(0);
      expect(state.currentRound).to.equal(2);
    });

    it("collects points and advances to next round", async function () {
      await startGameWithApproval(player);

      await balloonGame.connect(player).pumpBalloon();
      await balloonGame.connect(player).pumpBalloon();

      const roundScore = await balloonGame.calculateRoundScore(2);
      await expect(balloonGame.connect(player).collectPoints())
        .to.emit(balloonGame, "PointsCollected")
        .withArgs(player.address, 1, roundScore, roundScore);

      const state = await balloonGame.games(player.address);
      expect(state.currentRound).to.equal(2);
      expect(state.score).to.equal(roundScore);
      expect(state.pumpCount).to.equal(0);
    });

    it("requires pumps before collecting points", async function () {
      await startGameWithApproval(player);
      await expect(balloonGame.connect(player).collectPoints()).to.be.revertedWith(
        "BalloonGame: no points to collect"
      );
    });

    it("completes five rounds without popping", async function () {
      await startGameWithApproval(player);

      for (let round = 0; round < 5; round++) {
        await balloonGame.connect(player).pumpBalloon();
        await balloonGame.connect(player).pumpBalloon();
        await balloonGame.connect(player).collectPoints();
      }

      const state = await balloonGame.games(player.address);
      expect(state.isActive).to.equal(false);
      expect(await balloonGame.highScores(player.address)).to.be.gt(0);
    });

    it("forfeits and refunds when no pumps occurred", async function () {
      await startGameWithApproval(player);

      const balanceBefore = await usdc.balanceOf(player.address);
      await expect(balloonGame.connect(player).forfeitGame())
        .to.emit(balloonGame, "EntryFeeRefunded")
        .withArgs(player.address, ENTRY_FEE);

      const balanceAfter = await usdc.balanceOf(player.address);
      expect(balanceAfter).to.equal(balanceBefore + ENTRY_FEE);

      const state = await balloonGame.games(player.address);
      expect(state.isActive).to.equal(false);
    });

    it("does not refund after pumps occur", async function () {
      await startGameWithApproval(player);
      await balloonGame.connect(player).pumpBalloon();

      const balanceBefore = await usdc.balanceOf(player.address);
      await balloonGame.connect(player).forfeitGame();
      const balanceAfter = await usdc.balanceOf(player.address);
      expect(balanceAfter).to.equal(balanceBefore);
    });

    it("tracks high scores", async function () {
      await startGameWithApproval(player);

      for (let round = 0; round < 5; round++) {
        await balloonGame.connect(player).pumpBalloon();
        await balloonGame.connect(player).collectPoints();
      }

      const highScore = await balloonGame.highScores(player.address);
      expect(highScore).to.be.gt(0);
    });
  });

  describe("Sub account integration", function () {
    beforeEach(async function () {
      await balloonGame.connect(player).setSubAccountAuthorization(subAccount.address, true);
      await balloonGame
        .connect(player)
        .configureSpendPermission(subAccount.address, ENTRY_FEE * 3n, true);
      await approveEntryFee(player, ENTRY_FEE * 3n);
    });

    it("allows an authorized sub account to start a game", async function () {
      await expect(balloonGame.connect(subAccount).startGameFor(player.address))
        .to.emit(balloonGame, "GameStarted")
        .withArgs(player.address, subAccount.address, ENTRY_FEE);

      const state = await balloonGame.games(player.address);
      expect(state.isActive).to.equal(true);
    });

    it("consumes spend allowances per game", async function () {
      await balloonGame.connect(subAccount).startGameFor(player.address);
      await expect(balloonGame.connect(player).forfeitGame()).to.emit(
        balloonGame,
        "EntryFeeRefunded"
      );

      const [allowance] = await balloonGame.getSpendPermission(player.address, subAccount.address);
      expect(allowance).to.equal(ENTRY_FEE * 2n);
    });

    it("prevents sub account actions without authorization", async function () {
      await balloonGame
        .connect(player)
        .configureSpendPermission(subAccount.address, ENTRY_FEE, true);
      await approveEntryFee(player);

      await expect(
        balloonGame.connect(otherPlayer).startGameFor(player.address)
      ).to.be.revertedWith("BalloonGame: unauthorized sub account");
    });

    it("prevents sub account actions when spend permission is disabled", async function () {
      await balloonGame
        .connect(player)
        .configureSpendPermission(subAccount.address, ENTRY_FEE, false);
      await approveEntryFee(player);

      await expect(
        balloonGame.connect(subAccount).startGameFor(player.address)
      ).to.be.revertedWith("BalloonGame: spend permission disabled");
    });

    it("allows an authorized sub account to play full rounds", async function () {
      await balloonGame.connect(subAccount).startGameFor(player.address);

      for (let i = 0; i < 3; i++) {
        await balloonGame.connect(subAccount).pumpBalloonFor(player.address);
      }

      await balloonGame.connect(subAccount).collectPointsFor(player.address);

      const state = await balloonGame.games(player.address);
      expect(state.currentRound).to.equal(2);
      expect(state.score).to.equal(await balloonGame.calculateRoundScore(3));
    });
  });

  describe("Administrative controls", function () {
    beforeEach(async function () {
      await startGameWithApproval(player);
    });

    it("allows the owner to withdraw accumulated fees", async function () {
      const withdrawAmount = ENTRY_FEE;
      await expect(balloonGame.connect(deployer).withdrawFees(treasury.address, withdrawAmount))
        .to.changeTokenBalances(usdc, [balloonGame, treasury], [-withdrawAmount, withdrawAmount]);
    });

    it("prevents non-owners from withdrawing fees", async function () {
      await expect(
        balloonGame.connect(player).withdrawFees(player.address, ENTRY_FEE)
      ).to.be.revertedWithCustomError(balloonGame, "OwnableUnauthorizedAccount");
    });
  });

  describe("Utility functions", function () {
    it("returns correct points for early pumps", async function () {
      expect(await balloonGame.calculatePoints(1)).to.equal(10);
      expect(await balloonGame.calculatePoints(2)).to.equal(25);
      expect(await balloonGame.calculatePoints(3)).to.equal(50);
      expect(await balloonGame.calculatePoints(4)).to.equal(80);
    });

    it("returns correct pop chance denominators", async function () {
      expect(await balloonGame.calculatePopChance(1)).to.equal(0);
      expect(await balloonGame.calculatePopChance(2)).to.equal(0);
      expect(await balloonGame.calculatePopChance(3)).to.equal(7);
      expect(await balloonGame.calculatePopChance(4)).to.equal(6);
      expect(await balloonGame.calculatePopChance(9)).to.equal(1);
    });

    it("computes round scores correctly", async function () {
      const score = await balloonGame.calculateRoundScore(3);
      const expected =
        (await balloonGame.calculatePoints(1)) +
        (await balloonGame.calculatePoints(2)) +
        (await balloonGame.calculatePoints(3));
      expect(score).to.equal(expected);
    });
  });

  describe("Gas usage", function () {
    it("keeps pump transactions under 100k gas", async function () {
      await startGameWithApproval(player);
      const tx = await balloonGame.connect(player).pumpBalloon();
      const receipt = await tx.wait();
      expect(receipt.gasUsed).to.be.lt(100_000n);
    });

    it("keeps collect transactions under 100k gas", async function () {
      await startGameWithApproval(player);
      await balloonGame.connect(player).pumpBalloon();
      const tx = await balloonGame.connect(player).collectPoints();
      const receipt = await tx.wait();
      expect(receipt.gasUsed).to.be.lt(100_000n);
    });
  });

  describe("Concurrent games", function () {
    it("allows multiple players to play independently", async function () {
      await startGameWithApproval(player);
      await startGameWithApproval(otherPlayer);

      await balloonGame.connect(player).pumpBalloon();
      await balloonGame.connect(otherPlayer).pumpBalloon();

      const playerState = await balloonGame.games(player.address);
      const otherState = await balloonGame.games(otherPlayer.address);

      expect(playerState.pumpCount).to.equal(1);
      expect(otherState.pumpCount).to.equal(1);
    });
  });
});
