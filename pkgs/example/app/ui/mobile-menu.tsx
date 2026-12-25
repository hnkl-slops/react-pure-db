import { Menu } from "lucide-react";
import { Drawer } from "@/components/drawer";
import { Sidebar } from "./sidebar";

/** Holds the sidebar on screens that are too narrow to show it all the time. */
export function MobileMenu() {
  return (
    <div className="lg:hidden">
      <Drawer
        label="メニュー"
        side="left"
        triggerClassName="grid size-10 place-items-center rounded-lg hover:bg-side"
        trigger={<Menu className="size-5" />}
      >
        <Sidebar />
      </Drawer>
    </div>
  );
}
