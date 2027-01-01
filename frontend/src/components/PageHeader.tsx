import type { ReactNode } from "react";

/** The browser's tab names the page by its title, or by tab where pages share a title. */
type Props = { title: string; tab?: string; baseline?: boolean; children?: ReactNode };

export function PageHeader({ title, tab = title, baseline, children }: Props) {
  return (
    <div className={`flex flex-none gap-[18px] px-6 pt-3 pb-2.5 ${baseline ? "items-baseline" : "items-center"}`}>
      <title>{`${tab} | Accountable`}</title>
      <h1 className="min-w-0 truncate">{title}</h1>
      {children}
    </div>
  );
}
