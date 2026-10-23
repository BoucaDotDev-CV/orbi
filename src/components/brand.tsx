import Link from "next/link";
export function Brand({ href = "/" }: { href?: string }) {
  return (
    <Link className="brand" href={href} aria-label="Orbi — início">
      <span className="brand-mark">
        <span />
      </span>
      Orbi.
    </Link>
  );
}
