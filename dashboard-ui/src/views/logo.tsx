/** The gitcalendar mark: the same icon thegitcalendar.com uses as its favicon. */
export function Logo({ size = 20 }: { size?: number }) {
  return <img src="/dashboard/logo.png" alt="" aria-hidden width={size} height={size} className="shrink-0" />;
}
