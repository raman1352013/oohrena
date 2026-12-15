import { useUserName } from "@/lib/admin-users-api";

/** Shows a user's name instead of their USR- ID (the ID stays in the tooltip). */
export function UserName({ id }: { id: string | null | undefined }) {
  const { data } = useUserName(id);
  if (!id) return <>—</>;
  return <span title={id}>{data || id}</span>;
}
