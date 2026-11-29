import { type JSX, useEffect, useState } from "react";

import { request } from "@/api/request";
import { type Acquisition } from "@server/acquisition/acquisition.schema";
import { Icon, SpinnerIcon, Table, type Column } from "@/components";
import { formatCost } from "@server/shared/utils";

const columns: Array<Column<Acquisition>> = [
  { id: "id", header: "ID", cell: (acquisition) => acquisition.id },
  { id: "supplier_name", header: "Supplier Name", cell: (acquisition) => acquisition.supplier_name },
  { id: "purchase_date", header: "Purchase Date", cell: (acquisition) => acquisition.purchase_date },
  { id: "purchase_price", header: "Purchase Price", cell: (acquisition) => acquisition.purchase_price },
  { id: "freight_cost", header: "Freight Cost", cell: (acquisition) => formatCost(acquisition.freight_cost) },
  { id: "manifest", header: "Manifest", cell: (acquisition) => JSON.stringify(acquisition.manifest) },
  { id: "notes", header: "Notes", cell: (acquisition) => acquisition.notes ?? "" },
];

export const AcquisitionsPage = () => {
  // Data state
  const [data, setData] = useState<Acquisition[]>([]);

  // Request states
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);

    request<Acquisition[]>(`/acquisitions`, { signal: controller.signal }).then((result) => {
      if (!result.ok && "aborted" in result) {
        return;
      }

      if (!result.ok) {
        setData([]);
        setError(result.error);
        setIsLoading(false);
        return;
      }

      setData(result.data);
      setError(null);
      setIsLoading(false);
    });

    return () => controller.abort();
  }, []);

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
        ? <p>An error occurred while loading the acquisitions. Please refresh the page.</p>
        : <p>No acquisitions</p>;

  return (
    <div className="bg-white rounded-lg p-4">
      <Table
        caption="Acquisitions"
        columns={columns}
        empty={spinnerOrMessage}
        getRowKey={(acquisition) => acquisition.id}
        rows={data}
      />
    </div>
  );
};
