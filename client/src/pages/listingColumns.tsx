import { ItemConditionBadge, type Column } from "@/components";
import { focusRing } from "@/components/styles";
import { cx } from "@/utils/cx";
import { type Item, ItemCondition, ItemConditionLabel } from "@server/item/item.schema";
import { ListingPlatformLabel } from "@server/listing/listing.schema";
import { formatCost } from "@server/shared/utils";

export type ListingStatus = "ready_to_list" | "listed";

export const conditionOptions = ItemCondition.options.map((value) => ({
  value,
  label: ItemConditionLabel[value],
}));

export const dataColumns: Array<Column<Item>> = [
  { id: "name", header: "Name", width: "150px", filter: { type: "text" }, cell: (item) => item.name },
  { id: "acquisition_id", header: "Acquisition ID", width: "120px", filter: { type: "text" }, cell: (item) => item.acquisition_id },
  { id: "sku", header: "SKU", width: "170px", filter: { type: "text" }, cell: (item) => item.sku },
  {
    id: "allocated_cost",
    header: "Cost",
    align: "right",
    width: "100px",
    filter: { type: "range", min: 0, max: 0, step: 0.01 },
    cell: (item) => formatCost(item.allocated_cost),
  },
  {
    id: "condition",
    header: "Condition",
    width: "120px",
    filter: { type: "select", options: conditionOptions },
    cell: (item) => <ItemConditionBadge condition={item.condition} />,
  },
  {
    id: "list_price",
    header: "List price",
    align: "right",
    width: "120px",
    filter: { type: "range", min: 0, max: 0, step: 0.01 },
    cell: (item) => (item.list_price === null ? "N/A" : formatCost(item.list_price)),
  },
  {
    id: "listing_url",
    header: "Listings",
    width: "220px",
    filter: { type: "text" },
    cell: (item) => item.listings.length === 0 ? "N/A" : (
      <span className="flex min-w-0 flex-col gap-1">
        {item.listings.map((listing) => (
          <span key={listing.id} className="block max-w-52 truncate">
            <span className="text-fg-muted">{ListingPlatformLabel[listing.platform]}: </span>
            {listing.url === "" ? listing.status : (
              <a href={listing.url} target="_blank" rel="noopener noreferrer" className={cx("text-brand-fg underline", focusRing)}>
                {listing.url}
              </a>
            )}
            {listing.last_error && <span className="block truncate text-caption text-error-fg">{listing.last_error}</span>}
          </span>
        ))}
      </span>
    ),
  },
];

export const emptyListingCopy = (status: ListingStatus, filtered: boolean) => {
  if (filtered) return "No items match these filters";
  return status === "ready_to_list" ? "No items are ready to list" : "No listed items";
};

export const listingColumnsWithFilters = (
  highestAllocatedCost: number,
  highestListPrice: number,
  availableConditions: Array<Partial<ItemCondition>>,
): Array<Column<Item>> => [
  ...dataColumns.map((column) => {
    if (column.id === "allocated_cost" && column.filter?.type === "range") {
      return { ...column, filter: { ...column.filter, max: highestAllocatedCost } };
    }
    if (column.id === "list_price" && column.filter?.type === "range") {
      return { ...column, filter: { ...column.filter, max: highestListPrice } };
    }
    if (column.id === "condition" && column.filter?.type === "select") {
      return {
        ...column,
        filter: {
          ...column.filter,
          options: availableConditions.map((value) => ({
            value,
            label: ItemConditionLabel[value],
          })),
        },
      };
    }
    return column;
  }),
  {
    id: "date_listed",
    header: "Date Listed",
    sortable: true,
    cell: () => null,
  },
];
