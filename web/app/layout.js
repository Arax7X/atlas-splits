import "./globals.css";

export const metadata = {
  title: "Atlas Splits",
  description: "Speedrun split analytics",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
