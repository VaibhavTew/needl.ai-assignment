import { Workspace } from "@/components/workspace";
import { liveEnabled } from "@/lib/provider";

export const dynamic = "force-dynamic";

export default function Page() { return <Workspace live={liveEnabled()} />; }
