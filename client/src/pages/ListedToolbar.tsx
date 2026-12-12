import { useId, useState, type ReactNode } from "react";

import {
  Badge,
  Button,
  CloseIcon,
  Dialog,
  DialogBody,
  DialogClose,
  DialogDescription,
  DialogTitle,
  FilterIcon,
  Icon,
  Range,
  Select,
  SortIcon,
  TextField,
  type Column,
  type TableFilter,
  type TableSort,
} from "@/components";
import { focusRing } from "@/components/styles";
import { cx } from "@/utils/cx";
import { SortOrder } from "@server/shared/schema";
import { type Item } from "@server/item/item.schema";

const chipClass =
  "inline-flex max-w-full items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-caption";

const sortOptionValue = (columnId: string, order: SortOrder): string => `${columnId}:${order}`;

const sortFromOption = (value: string): TableSort | undefined => {
  const splitAt = value.indexOf(":");
  if (splitAt < 0) return undefined;
  const order = SortOrder.safeParse(value.slice(splitAt + 1));
  if (!order.success) return undefined;
  return { columnId: value.slice(0, splitAt), order: order.data };
};

const filterValue = (filters: TableFilter[], columnId: string): string =>
  filters.find((filter) => filter.columnId === columnId)?.value ?? "";

const rangeValue = (value: string, min: number, max: number): [number, number] => {
  const [lowRaw, highRaw] = value.split(",");
  const low = Number(lowRaw);
  const high = Number(highRaw);
  return [
    Number.isFinite(low) ? low : min,
    Number.isFinite(high) ? high : max,
  ];
};

const columnLabel = (header: ReactNode, id: string) =>
  typeof header === "string" || typeof header === "number" ? String(header) : id;

type ListedToolbarProps = {
  columns: Array<Column<Item>>;
  sort: TableSort | undefined;
  filters: TableFilter[];
  onSort: (sort: TableSort) => void;
  onFilter: (filter: TableFilter) => void;
  children: ReactNode;
};

export const ListedToolbar = ({
  columns,
  sort,
  filters,
  onSort,
  onFilter,
  children,
}: ListedToolbarProps) => {
  const sortId = useId();
  const [isFilterDialogOpen, setFilterDialogOpen] = useState(false);
  const filterColumns = columns.filter((column) => column.filter);
  const sortedColumn = columns.find((column) => column.id === sort?.columnId);
  const sortLabel = sort
    ? columnLabel(sortedColumn?.header ?? sort.columnId, sort.columnId)
    : "";
  const activeFilters = filters.filter((filter) => filter.value.trim() !== "");
  const showViewStrip = activeFilters.length > 0 || sort !== undefined;

  return (
    <div className="w-full min-w-0">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="m-0 min-w-0 flex-1 py-2 text-left text-heading">Listings</h1>
          <Badge variant="success" dot>Listed</Badge>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {filterColumns.length > 0 ? (
            <>
              <Button
                variant="outline"
                className="size-9 px-0!"
                aria-label="Filter"
                aria-pressed={activeFilters.length > 0}
                onClick={() => setFilterDialogOpen(true)}
              >
                <Icon className="size-6 md:size-7">
                  <FilterIcon />
                </Icon>
              </Button>
              <Dialog open={isFilterDialogOpen} onClose={() => setFilterDialogOpen(false)}>
                <div className="flex items-start gap-3 p-4">
                  <div className="grid min-w-0 flex-1 gap-1">
                    <DialogTitle>Filter</DialogTitle>
                    <DialogDescription>Show items that match these fields.</DialogDescription>
                  </div>
                  <DialogClose />
                </div>
                <DialogBody className="grid gap-4">
                  {filterColumns.map((column) => {
                    const filter = column.filter;
                    if (!filter) return null;
                    const label = columnLabel(column.header, column.id);
                    const value = filterValue(filters, column.id);
                    if (filter.type === "text") {
                      return (
                        <TextField
                          key={column.id}
                          label={label}
                          value={value}
                          onChange={(event) => onFilter({ columnId: column.id, value: event.target.value })}
                        />
                      );
                    }
                    if (filter.type === "range") {
                      return (
                        <Range
                          key={column.id}
                          label={label}
                          min={filter.min}
                          max={filter.max}
                          step={filter.step}
                          value={rangeValue(value, filter.min, filter.max)}
                          onChange={([low, high]) => onFilter({ columnId: column.id, value: `${low},${high}` })}
                        />
                      );
                    }
                    if (filter.type === "select") {
                      return (
                        <Select
                          key={column.id}
                          label={label}
                          value={value}
                          onChange={(event) => onFilter({ columnId: column.id, value: event.target.value })}
                        >
                          <option value="">{`Any ${label.toLowerCase()}`}</option>
                          {filter.options.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </Select>
                      );
                    }
                    return null;
                  })}
                </DialogBody>
              </Dialog>
            </>
          ) : null}
          <div className="relative size-9">
            <select
              id={sortId}
              aria-label="Sort"
              className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 outline-none"
              value={sort ? sortOptionValue(sort.columnId, sort.order) : ""}
              onChange={(event) => {
                const next = sortFromOption(event.target.value);
                if (next) onSort(next);
              }}
            >
              <option value="" disabled>
                Sort
              </option>
              {columns.filter((column) => column.sortable !== false).flatMap((column) => {
                const label = columnLabel(column.header, column.id);
                return SortOrder.options.map((order) => (
                  <option key={sortOptionValue(column.id, order)} value={sortOptionValue(column.id, order)}>
                    {`${label} ${order === "asc" ? "ascending" : "descending"}`}
                  </option>
                ));
              })}
            </select>
            <Button
              variant="outline"
              tabIndex={-1}
              aria-hidden
              className={cx(
                "pointer-events-none size-9 px-0!",
                "peer-hover:bg-neutral-100 peer-active:bg-neutral-200",
                "dark:peer-hover:bg-neutral-800 dark:peer-active:bg-neutral-700",
                "peer-focus-visible:border-focus peer-focus-visible:ring-2 peer-focus-visible:ring-focus peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-canvas",
              )}
            >
              <Icon className="size-6 md:size-7">
                <SortIcon />
              </Icon>
            </Button>
          </div>
        </div>
      </div>
      {showViewStrip ? (
        <div className="mb-2 flex flex-wrap items-center gap-2" aria-label="Active view">
          {activeFilters.map((filter) => {
            const column = columns.find((entry) => entry.id === filter.columnId);
            const label = columnLabel(column?.header ?? filter.columnId, filter.columnId);
            return (
              <span key={filter.columnId} className={chipClass}>
                <span className="min-w-0 truncate">
                  <span className="text-fg-muted">{label}: </span>
                  {filter.value}
                </span>
                <button
                  type="button"
                  className={cx(
                    "inline-flex size-5 shrink-0 items-center justify-center rounded-sm text-fg-muted hover:bg-neutral-100 hover:text-fg dark:hover:bg-neutral-800",
                    focusRing,
                  )}
                  aria-label={`Clear ${label} filter`}
                  onClick={() => onFilter({ columnId: filter.columnId, value: "" })}
                >
                  <Icon size="sm">
                    <CloseIcon />
                  </Icon>
                </button>
              </span>
            );
          })}
          {sort ? (
            <span className={chipClass}>
              <span className="min-w-0 truncate">
                Sorted by {sortLabel} {sort.order === "asc" ? "ascending" : "descending"}
              </span>
            </span>
          ) : null}
        </div>
      ) : null}
      {children}
    </div>
  );
};
