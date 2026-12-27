export class VarialModule {
  runChecks(): Promise<void>;
  getAddress(params?: {
    skipRequestAccess?: boolean;
  }): Promise<{ address: string }>;
  getNetwork(): Promise<{ networkPassphrase: string }>;
  signTransaction(
    xdr: string,
    opts: { networkPassphrase: string; address: string },
  ): Promise<{ signedTxXdr: string }>;
}
