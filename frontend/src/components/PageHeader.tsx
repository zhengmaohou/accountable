import type { ReactNode } from "react";

type Props = {
  title: string;
  /** The document number the title ends with, such as an invoice's. It's in JetBrains Mono, as numbers are. */
  number?: string;
  baseline?: boolean;
  children?: ReactNode;
};

export function PageHeader({ title, number = "", baseline, children }: Props) {
  const words = title.slice(0, title.length - number.length);
  return (
    <div className={`flex flex-none gap-[18px] px-6 pt-3 pb-2.5 ${baseline ? "items-baseline" : "items-center"}`}>
      <title>{`${title} | Accountable`}</title>
      <h1 className="min-w-0 truncate">
        {words}
        {number && <span className="num font-medium">{number}</span>}
      </h1>
      {children}
    </div>
  );
}
