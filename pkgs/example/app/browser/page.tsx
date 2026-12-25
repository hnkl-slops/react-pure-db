import { BrowserWorkspace } from "../ui/browser-workspace";

export default async function Page({ searchParams }: PageProps<"/browser">) {
  return <BrowserWorkspace params={await searchParams} />;
}
