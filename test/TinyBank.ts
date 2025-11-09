import hre from "hardhat";
import { expect } from "chai";
import { DECIMALS, MINTING_AMOUNT } from "./constant";
import { MyToken, TinyBank } from "../typechain-types";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";

describe("TinyBank", () => {
  let signers: HardhatEthersSigner[];
  let owner: HardhatEthersSigner;
  let managers: HardhatEthersSigner[];
  let myTokenC: MyToken;
  let tinyBankC: TinyBank;
  beforeEach(async () => {
    signers = await hre.ethers.getSigners();
    owner = signers[0];
    managers = [signers[1], signers[2], signers[3], signers[4], signers[5]];
    const managerAddresses = managers.map((m) => m.address);
    const managerCount = managerAddresses.length;

    myTokenC = await hre.ethers.deployContract(
      "MyToken",
      ["MyToken", "MT", DECIMALS, MINTING_AMOUNT],
      { signer: owner }
    );

    tinyBankC = await hre.ethers.deployContract(
      "TinyBank",
      [
        await myTokenC.getAddress(),
        owner.address,
        managerAddresses,
        managerCount,
      ],
      { signer: owner }
    );

    await myTokenC.connect(owner).setManager(tinyBankC.getAddress());
  });

  describe("Initialized state check", () => {
    it("should return totalStaked 0", async () => {
      expect(await tinyBankC.totalStaked()).equal(0);
    });
    it("should return staked 0 amount of signer0", async () => {
      const signer0 = signers[0];
      expect(await tinyBankC.staked(signer0.address)).equal(0);
    });
  });

  describe("Staking", async () => {
    it("should return staked amount", async () => {
      const signer0 = signers[0];
      const stakingAmount = hre.ethers.parseUnits("50", DECIMALS);
      await myTokenC.approve(await tinyBankC.getAddress(), stakingAmount);
      await tinyBankC.stake(stakingAmount);
      expect(await tinyBankC.staked(signer0.address)).equal(stakingAmount);
      expect(await tinyBankC.totalStaked()).equal(stakingAmount);
      expect(await myTokenC.balanceOf(tinyBankC)).equal(
        await tinyBankC.totalStaked()
      );
    });
  });

  describe("Withdraw", () => {
    it("should return 0 staked after withdrawing total token", async () => {
      const signer0 = signers[0];
      const stakingAmount = hre.ethers.parseUnits("50", DECIMALS);
      await myTokenC.approve(await tinyBankC.getAddress(), stakingAmount);
      await tinyBankC.stake(stakingAmount);
      await tinyBankC.withdraw(stakingAmount);
      expect(await tinyBankC.staked(signer0.address)).equal(0);
    });
  });

  describe("reward", () => {
    it("should reward 1MT every block", async () => {
      const signer0 = signers[0];
      const stakingAmount = hre.ethers.parseUnits("50", DECIMALS);
      await myTokenC.approve(tinyBankC.getAddress(), stakingAmount);
      await tinyBankC.stake(stakingAmount);

      const BLOCKS = 5n;
      const transferAmount = hre.ethers.parseUnits("1", DECIMALS);
      for (var i = 0; i < BLOCKS; i++) {
        await myTokenC.transfer(transferAmount, signer0.address);
      }

      await tinyBankC.withdraw(stakingAmount);
      expect(await myTokenC.balanceOf(signer0.address)).equal(
        hre.ethers.parseUnits((BLOCKS + MINTING_AMOUNT + 1n).toString())
      );
    });
  });

  describe("setRewardPerBlock Access Control (MultiManagedAccess)", () => {
    let hacker: HardhatEthersSigner;
    const rewardToChange = hre.ethers.parseUnits("10000", DECIMALS);

    beforeEach(() => {
      hacker = signers[6];
    });

    it("Should revert if a non-manager tries to confirm", async () => {
      await expect(tinyBankC.connect(hacker).confirm()).to.be.revertedWith(
        "You are not one of managers"
      );
    });

    it("Should revert if not all managers have confirmed", async () => {
      await tinyBankC.connect(managers[0]).confirm();
      await expect(
        tinyBankC.connect(owner).setRewardPerBlock(rewardToChange)
      ).to.be.revertedWith("Not all managers confirmed yet");
    });

    it("Should successfully change rewardPerBlock after all managers confirm", async () => {
      for (const manager of managers) {
        await tinyBankC.connect(manager).confirm();
      }
      await expect(tinyBankC.connect(owner).setRewardPerBlock(rewardToChange))
        .to.not.be.reverted;
    });

    it("Should require re-confirmation after a successful change (reset check)", async () => {
      for (const manager of managers) {
        await tinyBankC.connect(manager).confirm();
      }
      await tinyBankC.connect(owner).setRewardPerBlock(rewardToChange);
      await expect(
        tinyBankC.connect(owner).setRewardPerBlock(rewardToChange)
      ).to.be.revertedWith("Not all managers confirmed yet");
    });
  });
});
