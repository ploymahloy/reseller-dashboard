import { type JSX, useEffect, useState } from "react";

import { request } from "@/api/request";
import {
  type Item,
  type ItemPage,
  ItemCondition,
  ItemConditionLabel,
  ItemStatus,
  ItemStatusLabel,
} from "@server/item/item.schema";
import {
  Button,
  Pagination,
  Table,
  type Column,
  type TableSort,
  type TableFilter,
} from "@/components";
import { Icon, SpinnerIcon } from "@/components/Icon";
import { formatCost } from "@server/shared/utils";
import { ItemStatusDialog } from "./ItemStatusDialog";

const conditionOptions = ItemCondition.options.map((value) => ({
  value,
  label: ItemConditionLabel[value],
}));

const statusOptions = ItemStatus.options.map((value) => ({
  value,
  label: ItemStatusLabel[value],
}));

const dataColumns: Array<Column<Item>> = [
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
    cell: (item) => ItemConditionLabel[item.condition],
  },
  {
    id: "status",
    header: "Status",
    width: "130px",
    filter: { type: "select", options: statusOptions },
    cell: (item) => ItemStatusLabel[item.status],
  },
];

export const InventoryPage = () => {
  const [data, setData] = useState<Item[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalItems, setTotalItems] = useState(0);
  const [highestAllocatedCost, setHighestAllocatedCost] = useState(0);
  const [availableStatuses, setAvailableStatuses] = useState<Partial<ItemStatus>[]>([]);
  const [availableConditions, setAvailableConditions] = useState<Partial<ItemCondition>[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [sort, setSort] = useState<TableSort | undefined>(undefined);
  const [filters, setFilters] = useState<TableFilter[]>([]);
  const [revision, setRevision] = useState(0);
  const [action, setAction] = useState<Item | null>(null);

  useEffect(() => {
    const params = new URLSearchParams({
      page: page.toString(),
      page_size: pageSize.toString(),
    });

    if (sort) {
      params.set("sort", sort.columnId);
      params.set("order", sort.order);
    }

    for (const filter of filters) {
      const column = dataColumns.find((entry) => entry.id === filter.columnId);

      if (column?.filter?.type === "range") {
        const [min, max] = filter.value.split(",");
        if (min !== undefined && Number.isFinite(Number(min))) params.set(filter.columnId, min);
        if (max !== undefined && Number.isFinite(Number(max))) params.set(`${filter.columnId}_max`, max);
        continue;
      }

      const value = filter.value.trim();
      if (value !== "") params.set(filter.columnId, value);
    }

    return request<ItemPage>(`/items?${params}`, { setLoading: setIsLoading }).then((result) => {
      if (!result.ok) {
        setData([]);
        setTotalItems(0);
        setHighestAllocatedCost(0);
        setAvailableStatuses([]);
        setAvailableConditions([]);
        setError(result.error);
        return;
      }

      setData(result.data.items);
      setTotalItems(result.data.total_items);
      setHighestAllocatedCost(result.data.highest_allocated_cost);
      setAvailableStatuses(result.data.available_statuses);
      setAvailableConditions(result.data.available_conditions);
      setError(null);
    });
  }, [page, pageSize, sort, filters, revision]);

  const spinnerOrMessage: JSX.Element =
    isLoading
      ? (
        <>
          <Icon size="xl">
            <SpinnerIcon />
          </Icon>
          <span className="sr-only">Loading</span>
        </>
      )
      : error
        ? <p>An error occurred while loading the items. Please refresh the page.</p>
        : <p>{filters.length > 0 ? "No items match these filters" : "No items"}</p>;

  const tableColumns: Array<Column<Item>> = [
    ...dataColumns.map((column) => {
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
      if (column.id === "status" && column.filter?.type === "select") {
        return {
          ...column,
          filter: {
            ...column.filter,
            options: availableStatuses.map((value) => ({
              value,
              label: ItemStatusLabel[value],
            })),
          },
        };
      }
      return column;
    }),
    {
      id: "actions",
      header: "Actions",
      align: "right",
      width: "150px",
      sortable: false,
      cell: (item) => (
        <div className="flex justify-end">
          <Button variant="outline" onClick={() => setAction(item)}>Update status</Button>
        </div>
      ),
    },
  ];

  return (
    <>
      {action && (
        <ItemStatusDialog
          item={action}
          onClose={() => setAction(null)}
          onSaved={() => {
            setAction(null);
            setRevision((current) => current + 1);
          }}
        />
      )}
      <div className="rounded-lg bg-white p-4">
        <Table
          caption="Inventory"
          columns={tableColumns}
          empty={spinnerOrMessage}
          getRowKey={(item) => item.id}
          rows={data}
          sort={sort}
          filters={filters}
          onSort={({ columnId, order }) => {
            setSort({ columnId, order });
            setPage(1);
          }}
          onFilter={(next) => {
            setFilters((current) => {
              const rest = current.filter((entry) => entry.columnId !== next.columnId);
              if (next.value.trim() === "") return rest.length === current.length ? current : rest;
              return [...rest, next];
            });
            setPage(1);
          }}
        />
        <Pagination
          page={page}
          pageSize={pageSize}
          totalItems={totalItems}
          onPageChange={(nextPage) => setPage(nextPage)}
          onPageSizeChange={(nextPageSize) => {
            setPageSize(nextPageSize);
            setPage(1);
          }}
        />
      </div>
    </>
  );
};
