import type { Rows } from "react-pure-db";
import { getDatabase } from "@/db/database";
import { Attachment } from "@/db/models";
import { hasServerDatabase } from "@/lib/environment";

export async function GET(_request: Request, { params }: RouteContext<"/files/[id]">) {
  if (!hasServerDatabase) return new Response("Not Found", { status: 404 });
  const { id } = await params;
  const database = getDatabase();
  const attachment: Rows["attachments"] | undefined = database.first(<Attachment.Query where={{ id: Number(id) }} />);
  if (!attachment) return new Response("Not Found", { status: 404 });

  const { key, name, type } = attachment.file;
  return new Response(await database.storage.get(key), {
    headers: {
      // Uploaded HTML must never run on this origin.
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Content-Type": type,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
