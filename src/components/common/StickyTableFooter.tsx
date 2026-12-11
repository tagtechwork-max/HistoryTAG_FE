import { useLayoutEffect, useRef, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  footer: ReactNode;
};

export default function StickyTableFooter({ children, footer }: Props) {
  const tableScrollerRef = useRef<HTMLDivElement>(null);
  const scrollbarRef = useRef<HTMLDivElement>(null);
  const scrollbarTrackRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const tableScroller = tableScrollerRef.current!;
    const scrollbar = scrollbarRef.current!;
    const track = scrollbarTrackRef.current!;
    const table = tableScroller.querySelector("table");
    const tableHead = table?.tHead;
    const appHeader = document.querySelector("[data-app-header]");

    // The horizontal scroller prevents the table head from sticking to the viewport.
    const updateHead = () => {
      if (!tableHead) return;
      const bounds = tableScroller.getBoundingClientRect();
      const top = Math.max(0, appHeader?.getBoundingClientRect().bottom ?? 0);
      const offset = Math.max(0, Math.min(top - bounds.top, bounds.height - tableHead.offsetHeight));
      tableHead.style.transform = offset ? `translateY(${offset}px)` : "";
    };

    const updateTrack = () => {
      track.style.width = `${tableScroller.scrollWidth}px`;
      scrollbar.hidden = tableScroller.scrollWidth <= tableScroller.clientWidth;
      scrollbar.scrollLeft = tableScroller.scrollLeft;
      updateHead();
    };

    const observer = new ResizeObserver(updateTrack);
    observer.observe(tableScroller);
    if (table) observer.observe(table);
    if (tableHead) observer.observe(tableHead);
    if (appHeader) observer.observe(appHeader);
    window.addEventListener("scroll", updateHead, { passive: true });
    window.addEventListener("resize", updateHead);
    updateTrack();
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", updateHead);
      window.removeEventListener("resize", updateHead);
    };
  }, []);

  return (
    <div data-sticky-table-footer>
      <div
        ref={tableScrollerRef}
        className="overflow-x-auto [scrollbar-width:none]"
        onScroll={(event) => {
          const scrollbar = scrollbarRef.current;
          if (scrollbar) scrollbar.scrollLeft = event.currentTarget.scrollLeft;
        }}
      >
        {children}
      </div>
      <div className="sticky bottom-0 z-30 rounded-b-2xl bg-white dark:bg-gray-900">
        <div
          ref={scrollbarRef}
          className="overflow-x-auto overflow-y-hidden bg-gray-100 dark:bg-gray-800"
          tabIndex={0}
          role="region"
          aria-label="Cuộn ngang bảng hợp đồng"
          onScroll={(event) => {
            const tableScroller = tableScrollerRef.current;
            if (tableScroller) tableScroller.scrollLeft = event.currentTarget.scrollLeft;
          }}
        >
          <div ref={scrollbarTrackRef} className="h-px" />
        </div>
        {footer}
      </div>
    </div>
  );
}
