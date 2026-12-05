import { type JSX, useEffect, useState } from "react";

import { request } from "@/api/request";
import { type Acquisition, type ManifestJsonb } from "@server/acquisition/acquisition.schema";
import { Button, Icon, FileIcon, SpinnerIcon, Table, type Column, type TableSort, Dialog, DialogBody, DialogDescription, DialogTitle } from "@/components";
import { formatCost } from "@server/shared/utils";

const columns: Array<Column<Acquisition>> = [
  { id: "supplier_name", header: "Supplier Name", cell: (acquisition) => acquisition.supplier_name },
  { id: "purchase_date", header: "Purchase Date", width: "120px", cell: (acquisition) => acquisition.purchase_date },
  { id: "purchase_price", header: "Purchase Price", align: "right", width: "130px", cell: (acquisition) => formatCost(acquisition.purchase_price) },
  { id: "freight_cost", header: "Freight Cost", align: "right", width: "120px", cell: (acquisition) => formatCost(acquisition.freight_cost) },
  { id: "notes", header: "Notes", cell: (acquisition) => acquisition.notes ?? "" }
];

export const AcquisitionsPage = () => {
  // Add reactive manifest column to columns array
  const tableColumns: Array<Column<Acquisition>> = [
    { id: "id", header: "ID", width: "80px", cell: (acquisition) => acquisition.id },
    {
      id: "manifest",
      header: "Manifest",
      align: "center",
      width: "120px",
      sortable: false,
      cell: (acquisition) => {
        if (acquisition.manifest) {
          return (
            <Button variant="outline" onClick={() => setSelectedManifest(acquisition.manifest)}>
              <Icon><FileIcon /></Icon>
              <span className="sr-only">View manifest</span>
            </Button>
          );
        }
        return (
          <>
            <span className="text-fg-muted">N/A</span>
            <span className="sr-only">No manifest available.</span>
          </>
        );
      }
    },
    ...columns
  ];

  // Data state
  const [data, setData] = useState<Acquisition[]>([]);
  const [selectedManifest, setSelectedManifest] = useState<ManifestJsonb | null>(null);

  // Request states
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [sort, setSort] = useState<TableSort | undefined>(undefined);

  useEffect(() => {
    const params = new URLSearchParams();

    if (sort) {
      params.set("sort", sort.columnId);
      params.set("order", sort.order);
    }

    const query = params.toString();
    return request<Acquisition[]>(`/acquisitions${query ? `?${query}` : ""}`, { setLoading: setIsLoading }).then((result) => {
      if (!result.ok) {
        setData([]);
        setError(result.error);
        return;
      }

      setData(result.data);
      setError(null);
    });
  }, [sort]);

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
    <>
      {selectedManifest && (
        <Dialog open onClose={() => setSelectedManifest(null)} className="w-max">
          <DialogBody>
            <DialogTitle className="text-center">Manifest</DialogTitle>
            <DialogDescription>
              <pre className="whitespace-pre-wrap">{JSON.stringify(selectedManifest, null, 2)}</pre>
            </DialogDescription>
          </DialogBody>
        </Dialog>
      )}
      <div className="bg-white rounded-lg p-4">
        <Table
          caption="Acquisitions"
          columns={tableColumns}
          empty={spinnerOrMessage}
          getRowKey={(acquisition) => acquisition.id}
          rows={data}
          sort={sort}
          onSort={({ columnId, order }) => {
            setSort({ columnId, order });
          }}
        />
      </div>
    </>
  );
};
