import "@fontsource-variable/ibm-plex-sans";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "./globals.css";
export const metadata = {
  title: "Relay · Payout operations",
  description: "Fund, recover and verify Soroban payouts on Stellar testnet.",
  robots:
    process.env.NEXT_PUBLIC_PAGES === "yes"
      ? { index: true, follow: true }
      : { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
