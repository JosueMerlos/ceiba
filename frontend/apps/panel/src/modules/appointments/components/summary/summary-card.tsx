import { useId, type ReactNode } from "react";

/** One section of the overview, named by its heading. */
export function SummaryCard({
  title,
  note,
  className = "",
  children,
}: {
  title: string;
  note?: string;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={`flex flex-col gap-2.5 rounded-xl border border-muted px-4 py-3.5 ${className}`}
    >
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 id={id} className="font-sans text-base font-bold tracking-normal">
          {title}
        </h2>
        {note ? <span className="text-[13px] text-[var(--palette-kapok-600)]">{note}</span> : null}
      </div>
      {children}
    </section>
  );
}
