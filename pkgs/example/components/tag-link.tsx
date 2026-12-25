import Link from "next/link";
import { TagChip } from "./tag-chip";

export function TagLink({ name }: { name: string }) {
  return (
    <Link href={`?${new URLSearchParams({ tag: name })}`} className="flex rounded-md hover:brightness-95">
      <TagChip name={name} />
    </Link>
  );
}
