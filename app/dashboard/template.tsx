/** Remounts on every page change, so each page eases in. */
export default function DashboardTemplate({ children }: { children: React.ReactNode }) {
  return <div className="j10-page-enter">{children}</div>;
}
