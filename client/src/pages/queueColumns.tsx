import { ItemConditionBadge, type Column } from "@/components";
import { type Item, ItemCondition, ItemConditionLabel } from "@server/item/item.schema";
import { formatCost } from "@server/shared/utils";

const conditionOptions = ItemCondition.options.map((value) => ({
  value,
  label: ItemConditionLabel[value],
}));

export const queueColumns: Array<Column<Item>> = [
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
];

export const emptyQueueCopy = (filtered: boolean) =>
  filtered ? "No items match these filters" : "No items are ready to list";

export const queueColumnsWithFilters = (
  highestAllocatedCost: number,
  availableConditions: Array<Partial<ItemCondition>>,
): Array<Column<Item>> =>
  queueColumns.map((column) => {
    if (column.id === "allocated_cost" && column.filter?.type === "range") {
      return { ...column, filter: { ...column.filter, max: highestAllocatedCost } };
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
  });
