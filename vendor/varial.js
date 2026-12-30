// Adapted from @creit.tech/stellar-wallets-kit 2.8.0, VarialModule.
// Retain extension access, signing and network selection only. See LICENSE.
import {
  getAddress,
  getNetwork,
  isConnected,
  requestAccess,
  signTransaction,
} from "@stellar/freighter-api";
export class VarialModule {
  async runChecks() {
    if (!(await this.isAvailable())) {
      throw new Error("Varial is not connected");
    }
  }
  async isAvailable() {
    // If these values are set it means we are loading the module from the Varial mobile app and so we need to
    // use WalletConnect instead.
    if (
      window.stellar?.provider === "freighter" &&
      window.stellar?.platform === "mobile"
    )
      return false;
    if (
      window.stellar?.provider === "varial" &&
      window.stellar?.platform === "mobile"
    )
      return false;
    try {
      const response = await isConnected();
      return !response.error && response.isConnected;
    } catch (e) {
      console.error(e);
      return false;
    }
  }
  async getAddress(params) {
    try {
      await this.runChecks();
      if (params?.skipRequestAccess !== true) {
        const requestAccessResult = await requestAccess();
        if (requestAccessResult.error)
          throw new Error(
            requestAccessResult.error.message || "Wallet access declined",
          );
      }
      const { address, error } = await getAddress();
      if (error) return Promise.reject(error);
      if (!address) {
        return Promise.reject({
          code: -3,
          message:
            "Getting the address from Varial is not allowed, please request access first.",
        });
      }
      return { address };
    } catch (e) {
      throw e;
    }
  }
  async signTransaction(xdr, opts) {
    try {
      await this.runChecks();
      const { signedTxXdr, signerAddress, error } = await signTransaction(xdr, {
        address: opts?.address,
        networkPassphrase: opts?.networkPassphrase,
      });
      if (error) return Promise.reject(error);
      return { signedTxXdr, signerAddress: signerAddress };
    } catch (e) {
      throw e;
    }
  }
  async getNetwork() {
    try {
      await this.runChecks();
      const { network, networkPassphrase, error } = await getNetwork();
      if (error) return Promise.reject(error);
      return { network, networkPassphrase };
    } catch (e) {
      throw e;
    }
  }
}
