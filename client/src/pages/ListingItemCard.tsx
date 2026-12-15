import { type KeyboardEvent, type MouseEvent, useId, useRef, useState } from "react";

import { Button, Card, CardContent, CardImage, ItemConditionBadge } from "@/components";
import { focusRing } from "@/components/styles";
import { cx } from "@/utils/cx";
import { type Item, isListingUrl } from "@server/item/item.schema";
import { type Listing, ListingPlatformLabel } from "@server/listing/listing.schema";
import { formatCost, formatDate } from "@server/shared/utils";

type ListingItemCardProps = {
  item: Item;
  onActivate: (item: Item) => void;
  onRetry: (listing: Listing) => void;
  onSold: (item: Item) => void;
  onConfirmDown: (item: Item, listing: Listing) => void;
};

type QuickViewSide = "left" | "right";

const openListingUrl = (url: string) => {
  window.open(url, "_blank", "noopener,noreferrer");
};

/** Opens toward the viewport center: card on the left → panel right, and vice versa. */
const sideTowardCenter = (card: DOMRect): QuickViewSide => {
  const cardCenter = card.left + card.width / 2;
  return cardCenter < window.innerWidth / 2 ? "right" : "left";
};

const QuickViewCaret = ({ side }: { side: QuickViewSide }) => (
  <svg
    width="10"
    height="20"
    viewBox="0 0 10 20"
    aria-hidden
    className={cx(
      "relative z-10 block shrink-0",
      // Overlap the panel border so the caret reads as one connected shape.
      side === "right" ? "-mr-px" : "-ml-px rotate-180",
    )}
  >
    {/* Fill + open stroke so the flat edge against the panel has no double border. */}
    <path d="M10 0 0 10 10 20z" className="fill-surface" />
    <path
      d="M10 0 0 10 10 20"
      className="fill-none stroke-border"
      strokeWidth="1"
      strokeLinejoin="round"
    />
  </svg>
);

export const ListingItemCard = ({
  item,
  onActivate,
  onRetry,
  onSold,
  onConfirmDown,
}: ListingItemCardProps) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [quickViewOpen, setQuickViewOpen] = useState(false);
  const [quickViewSide, setQuickViewSide] = useState<QuickViewSide>("right");
  const panelId = useId();
  const retries = item.listings.filter((listing) => listing.last_error);
  const pendingEnds = item.listings.filter((listing) => listing.status === "end_pending");
  const listed = item.status === "listed";
  const hasAttention = retries.length > 0 || pendingEnds.length > 0 || listed;

  const openQuickView = () => {
    const root = rootRef.current;
    if (root) setQuickViewSide(sideTowardCenter(root.getBoundingClientRect()));
    setQuickViewOpen(true);
  };

  const activate = () => onActivate(item);

  const handleActivateKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    activate();
  };

  const handleListingRowClick = (event: MouseEvent, listing: Listing) => {
    event.stopPropagation();
    if (!isListingUrl(listing.url)) return;
    openListingUrl(listing.url);
  };

  const handleListingRowKeyDown = (event: KeyboardEvent, listing: Listing) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    event.stopPropagation();
    if (!isListingUrl(listing.url)) return;
    openListingUrl(listing.url);
  };

  return (
    <div
      ref={rootRef}
      className="relative"
      onMouseEnter={openQuickView}
      onMouseLeave={() => setQuickViewOpen(false)}
      onFocusCapture={openQuickView}
      onBlurCapture={(event) => {
        const next = event.relatedTarget;
        if (next instanceof Node && event.currentTarget.contains(next)) return;
        setQuickViewOpen(false);
      }}
    >
      <Card className="overflow-hidden">
        <div
          role="button"
          tabIndex={0}
          aria-label={`Edit ${item.name}`}
          aria-expanded={quickViewOpen}
          aria-controls={quickViewOpen ? panelId : undefined}
          onClick={activate}
          onKeyDown={handleActivateKeyDown}
          className={cx("cursor-pointer text-left", focusRing)}
        >
          {item.thumbnail_url ? (
            <CardImage src={item.thumbnail_url} alt="" className="aspect-square" />
          ) : (
            <div
              aria-hidden
              className="aspect-square w-full bg-neutral-100 dark:bg-neutral-800"
            />
          )}
          <CardContent className="grid gap-2 p-3">
            <p className="m-0 truncate text-title">{item.name}</p>
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <ItemConditionBadge condition={item.condition} />
              <span className="tabular-nums text-body">
                {item.list_price === null ? "N/A" : formatCost(item.list_price)}
              </span>
            </div>
          </CardContent>
        </div>
        {hasAttention ? (
          <div className="flex min-w-0 flex-col gap-2 border-t border-border px-3 py-3">
            {retries.map((listing) => (
              <Button
                key={`retry-${listing.id}`}
                variant="outline"
                onClick={() => onRetry(listing)}
              >
                Retry {ListingPlatformLabel[listing.platform]}
              </Button>
            ))}
            {pendingEnds.map((listing) => (
              <Button
                key={`confirm-${listing.id}`}
                variant="outline"
                onClick={() => onConfirmDown(item, listing)}
              >
                {ListingPlatformLabel[listing.platform]} is down
              </Button>
            ))}
            {listed ? (
              <Button variant="outline" onClick={() => onSold(item)}>
                Sold
              </Button>
            ) : null}
          </div>
        ) : null}
      </Card>

      {quickViewOpen && item.listings.length > 0 ? (
        <div
          className={cx(
            "absolute top-1/2 z-30 flex -translate-y-1/2 items-center",
            quickViewSide === "right" ? "left-full" : "right-full flex-row-reverse",
          )}
        >
          <QuickViewCaret side={quickViewSide} />
          <div
            id={panelId}
            role="dialog"
            aria-label={`Listings for ${item.name}`}
            className="w-max min-w-56 overflow-hidden rounded-md border border-border bg-surface shadow-lg"
            onClick={(event) => event.stopPropagation()}
          >
            <table className="w-full border-collapse text-left text-caption">
              <thead>
                <tr className="border-b border-border bg-neutral-50 dark:bg-neutral-900">
                  <th className="px-2 py-1.5 font-medium">Platform</th>
                  <th className="px-2 py-1.5 font-medium">List price</th>
                  <th className="px-2 py-1.5 font-medium">Date listed</th>
                </tr>
              </thead>
              <tbody>
                {item.listings.map((listing) => {
                  const live = isListingUrl(listing.url);
                  return (
                    <tr
                      key={listing.id}
                      tabIndex={live ? 0 : undefined}
                      role={live ? "link" : undefined}
                      aria-disabled={live ? undefined : true}
                      onClick={(event) => handleListingRowClick(event, listing)}
                      onKeyDown={(event) => handleListingRowKeyDown(event, listing)}
                      className={cx(
                        "border-b border-border last:border-b-0",
                        live
                          ? cx("cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800", focusRing)
                          : "cursor-default text-fg-muted",
                      )}
                    >
                      <td className="px-2 py-1.5">{ListingPlatformLabel[listing.platform]}</td>
                      <td className="px-2 py-1.5 tabular-nums">{formatCost(listing.price)}</td>
                      <td className="px-2 py-1.5">{formatDate(listing.created_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
};
