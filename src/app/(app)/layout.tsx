import type { ReactNode } from "react";
import PageReadingGuide from "@/components/PageReadingGuide";
import TopNav from "@/components/TopNav";
import ThemeToggle from "@/components/ThemeToggle";
import MotionToggle from "@/components/MotionToggle";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen min-w-0 bg-neutral-950 text-neutral-100">
      <header className="sticky top-0 z-30 w-full border-b border-neutral-800/90 bg-neutral-950/95 backdrop-blur-xl">
        <div className="mx-auto w-full max-w-7xl px-3 sm:px-4">
          <div className="dashboard-brand-row flex min-w-0 items-center justify-between gap-2 py-2.5">
            <div className="min-w-0 truncate text-sm font-semibold tracking-tight text-neutral-100">
              <span>Dynasty Boys</span>
              <span className="hidden sm:inline"> <span className="text-emerald-500">·</span> Market Terminal</span>
            </div>
            <div className="flex shrink-0 items-center gap-3"><span className="hidden text-[10px] text-neutral-600 md:inline">Read-only · data updates daily</span><span className="hidden lg:block"><MotionToggle /></span><ThemeToggle /></div>
          </div>
          <div className="border-t border-neutral-900/90"><TopNav /></div>
        </div>
      </header>
      <main className="mx-auto w-full min-w-0 max-w-7xl px-3 py-4 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:px-4 sm:py-6"><PageReadingGuide/>{children}</main>
    </div>
  );
}
