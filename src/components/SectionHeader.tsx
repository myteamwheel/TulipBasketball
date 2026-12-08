import Link from "next/link";

export default function SectionHeader({
  title,
  description,
  href,
  hrefLabel,
}: {
  title: string;
  description?: string;
  href?: string;
  hrefLabel?: string;
}) {
  return (
    <div className="mb-3 flex min-w-0 items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-lg font-semibold tracking-tight text-neutral-100">{title}</h2>
        {description ? <p className="mt-1 max-w-3xl text-sm leading-6 text-neutral-400">{description}</p> : null}
      </div>
      {href && hrefLabel ? (
        <Link href={href} className="inline-flex min-h-11 shrink-0 items-center text-sm font-medium text-emerald-400 hover:text-emerald-300 hover:underline">
          {hrefLabel}
        </Link>
      ) : null}
    </div>
  );
}
